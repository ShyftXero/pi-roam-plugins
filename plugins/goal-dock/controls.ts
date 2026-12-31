import type { GoalStatus, SessionGoalSnapshot } from './goals-wire.ts';

export const abandonedReason = 'Abandoned from Goal Dock.';
const labels: Record<GoalStatus,string> = {
  idle: 'Not started', active: 'Active', paused: 'Paused', blocked: 'Blocked',
  budget_limited: 'Budget limit reached', complete: 'Complete', stopped: 'Stopped',
};

export function goalControls(goal: Pick<SessionGoalSnapshot,'objective'|'status'>) {
  if (!goal.objective.trim() || goal.status === 'stopped') return null;
  return { status: labels[goal.status], pause: goal.status === 'active', resume: goal.status === 'paused' || goal.status === 'blocked',
    abandon: true, budgetReached: goal.status === 'budget_limited' };
}
