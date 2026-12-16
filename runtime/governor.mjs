export const TIER_ORDER = {
  free: 0,
  starter: 1,
  pro: 2,
  max: 3
};

export class GovernorError extends Error {
  constructor(message, decision) {
    super(message);
    this.name = 'GovernorError';
    this.decision = decision;
  }
}

export const DEFAULT_POLICY = {
  requireApprovalForSpend: true,
  requireApprovalForDestructive: true,
  maxSpendCents: 5000,
  allowedTiers: ['free', 'starter', 'pro', 'max']
};

function tierAllows(requiredTier, currentTier, allowedTiers) {
  if (!requiredTier) return true;
  if (!allowedTiers.includes(requiredTier)) return false;
  const required = TIER_ORDER[requiredTier];
  const current = TIER_ORDER[currentTier] ?? -1;
  return current >= required;
}

export class Governor {
  constructor(policy = {}) {
    this.policy = { ...DEFAULT_POLICY, ...policy };
  }

  evaluate({ agent, task = {}, context = {} } = {}) {
    const contract = agent?.contract ?? agent ?? {};
    const permissions = contract.permissions ?? {};
    const reasons = [];
    const warnings = [];

    const tier = context.tier ?? 'free';
    const requiredTier = contract.tierGate ?? permissions.tierGate ?? null;
    if (!tierAllows(requiredTier, tier, this.policy.allowedTiers)) {
      reasons.push(`tier gate: ${requiredTier} required, account is ${tier}`);
    }

    const spendCents = Number(task.spendCents ?? task.costCents ?? 0);
    const budgetRemainingCents = Number(context.budgetRemainingCents ?? this.policy.maxSpendCents);
    const spendsCredits = Boolean(permissions.spendsCredits || spendCents > 0);

    if (spendCents > budgetRemainingCents) {
      reasons.push(`budget: spend ${spendCents}c exceeds remaining ${budgetRemainingCents}c`);
    }

    if (spendCents > this.policy.maxSpendCents) {
      reasons.push(`policy: spend ${spendCents}c exceeds max ${this.policy.maxSpendCents}c`);
    }

    const needsApproval = Boolean(
      task.requiresApproval ||
      (spendsCredits && (permissions.requiresApproval || this.policy.requireApprovalForSpend)) ||
      (task.destructive && this.policy.requireApprovalForDestructive) ||
      (permissions.requiresApproval && !task.approved)
    );

    if (needsApproval && !task.approved) {
      reasons.push('approval required before execution');
    }

    if (task.destructive && !task.approved) {
      reasons.push('destructive action requires approval');
    }

    if (task.idempotencyKey === undefined && task.write === true) {
      warnings.push('write operation has no idempotencyKey');
    }

    return {
      allowed: reasons.length === 0,
      requiresApproval: needsApproval,
      reasons,
      warnings,
      spendCents,
      budgetRemainingCents,
      tier,
      requiredTier,
      agentId: contract.id ?? null
    };
  }

  assertAllowed(input) {
    const decision = this.evaluate(input);
    if (!decision.allowed) {
      throw new GovernorError(`Governor blocked ${input?.agent?.id ?? input?.agent?.contract?.id ?? 'task'}: ${decision.reasons.join('; ')}`, decision);
    }
    return decision;
  }
}

export function evaluateTask(input, policy) {
  return new Governor(policy).evaluate(input);
}
