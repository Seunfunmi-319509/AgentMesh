import { createHash } from "node:crypto";
import {
  Asset,
  Horizon,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { auditEntryNames, sanitizeTaskId } from "./audit";
import { STELLAR_TESTNET } from "./config";
import {
  createHorizonServer,
  PreflightError,
  preflightSettlement,
} from "./preflight";

export { sanitizeTaskId };

export type SettlementRequest = {
  taskId: string;
  destination: string;
  amountXlm: string;
  participants: string[];
  riskScore?: number;
  riskDecision: "approved" | "rejected";
  outcome: string;
};

export type SettlementResult = {
  operationId: string;
  txHash: string;
  ledger: number;
  feeCharged: string;
  auditKey: string;
  sourceAccount: string;
  destinationAccount: string;
  amountXlm: string;
};

export class StellarTestnetClient {
  private readonly server: Horizon.Server;
  private readonly signer: Keypair;

  constructor(
    secret: string,
    horizon: string | Horizon.Server = STELLAR_TESTNET.horizonUrl
  ) {
    if (!secret) {
      throw new Error("STELLAR_EXECUTOR_SECRET is required for testnet execution");
    }
    this.signer = Keypair.fromSecret(secret);
    this.server =
      typeof horizon === "string" ? createHorizonServer(horizon) : horizon;
  }

  get publicKey(): string {
    return this.signer.publicKey();
  }

  async settleAndRecordAudit(request: SettlementRequest): Promise<SettlementResult> {
    const { report, sourceAccount } = await preflightSettlement(this.server, {
      source: this.publicKey,
      destination: request.destination,
      amountXlm: request.amountXlm,
      taskId: request.taskId,
    });
    if (!report.ok || !report.estimate || !sourceAccount) {
      throw new PreflightError(report);
    }

    const { auditKey, ...entryNames } = auditEntryNames(request.taskId);
    const auditPayload = JSON.stringify({
      taskId: request.taskId,
      participants: request.participants,
      riskScore: request.riskScore,
      riskDecision: request.riskDecision,
      outcome: request.outcome,
      completedAt: new Date().toISOString(),
    });
    const auditDigest = createHash("sha256").update(auditPayload).digest();
    const participantDigest = createHash("sha256")
      .update(request.participants.join(","))
      .digest("hex");

    const transaction = new TransactionBuilder(sourceAccount, {
      fee: String(report.estimate.baseFee),
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          destination: request.destination,
          asset: Asset.native(),
          amount: request.amountXlm,
        })
      )
      .addOperation(Operation.manageData({ name: entryNames.digest, value: auditDigest }))
      .addOperation(
        Operation.manageData({
          name: entryNames.risk,
          value: `${request.riskDecision}:${request.riskScore ?? "n/a"}`,
        })
      )
      .addOperation(
        Operation.manageData({
          name: entryNames.agents,
          value: participantDigest,
        })
      )
      .addMemo(Memo.text(`agentmesh:${sanitizeTaskId(request.taskId)}`.slice(0, 28)))
      .setTimeout(60)
      .build();

    transaction.sign(this.signer);
    const result = await this.server.submitTransaction(transaction);
    if (!result.successful) {
      throw new Error(`Stellar transaction ${result.hash} was not successful`);
    }

    return {
      operationId: auditKey,
      txHash: result.hash,
      ledger: result.ledger,
      feeCharged: transaction.fee,
      auditKey,
      sourceAccount: this.publicKey,
      destinationAccount: request.destination,
      amountXlm: request.amountXlm,
    };
  }
}
