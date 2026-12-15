export type AdminTaskPriority = 'High' | 'Normal' | 'Info';
export type AdminTaskStatus = 'pending' | 'completed';

export interface AdminCommandTask {
  id: string;
  category: 'voters' | 'candidates' | 'sms' | 'scratch' | 'config' | 'certificates' | 'schedule';
  title: string;
  description: string;
  priority: AdminTaskPriority;
  status: AdminTaskStatus;
  electionId: string;
  electionTitle: string;
  createdAt: string;
  assignedTo: string;
  targetTab: string;
  count: number;
}

export interface AdminCommandMetrics {
  pendingVoterApprovals: number;
  pendingSelfRegVotersCount: number;
  pendingDelegateRowsCount: number;
  pendingCandidateApprovals: number;
  voterCodesAwaitingSms: number;
  pendingScratchRequestsCount: number;
  certificatesPendingIssuance: number;
  totalVoters: number;
  totalCandidates: number;
  totalPositions: number;
  totalVotes: number;
  registrationCompletionPercent: number;
}

export interface AdminSystemStatusInfo {
  operational: boolean;
  databaseMode: string;
  databaseConnected: boolean;
  lastBackupAt: string | null;
  uptimeSeconds: number;
  serverTimestamp: string;
}

export interface AdminCommandSummaryResponse {
  success: boolean;
  electionId: string;
  electionTitle: string;
  metrics: AdminCommandMetrics;
  tasks: AdminCommandTask[];
  systemStatus: AdminSystemStatusInfo;
}
