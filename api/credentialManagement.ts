import express from 'express';
import { getVotingMethodLabel } from './votingModeUtils.js';

export interface CredentialManagementRouterDeps {
  memoryStore: any;
  getSessionFromRequest: (req: express.Request) => any;
  ensureDatabaseHydrated: () => Promise<boolean>;
}

export function createCredentialManagementRouter(
  deps: CredentialManagementRouterDeps
): express.Router {
  const router = express.Router();
  const { memoryStore, getSessionFromRequest, ensureDatabaseHydrated } = deps;

  router.get('/admin/credential-management-overview', async (req, res) => {
    try {
      await ensureDatabaseHydrated().catch(() => false);
      const session = getSessionFromRequest(req);
      if (!session || session.role !== 'admin') {
        return res.status(401).json({
          success: false,
          message: 'Administrator authentication is required.',
        });
      }

      const electionFilter = String(req.query.electionId || '').trim();
      const teamLeadFilter = String(req.query.teamLeadId || '').trim();
      const registrationStatusFilter = String(req.query.registrationStatus || '').trim().toLowerCase();
      const cardStatusFilter = String(req.query.cardStatus || '').trim().toUpperCase();
      const smsStatusFilter = String(req.query.smsStatus || '').trim().toLowerCase();
      const credentialTypeFilter = String(req.query.credentialType || '').trim().toUpperCase();
      const searchFilter = String(req.query.search || '').trim().toLowerCase();

      const elections = Array.isArray(memoryStore.elections) ? memoryStore.elections : [];
      const teamLeads = Array.isArray(memoryStore.teamLeads) ? memoryStore.teamLeads : [];
      const scratchCards = Array.isArray(memoryStore.scratchCards) ? memoryStore.scratchCards : [];
      const scratchRequests = Array.isArray(memoryStore.teamLeadScratchCardRequests)
        ? memoryStore.teamLeadScratchCardRequests
        : [];
      const scratchAllocations = Array.isArray(memoryStore.delegateScratchCardAllocations)
        ? memoryStore.delegateScratchCardAllocations
        : [];
      const delegateSubmissions = Array.isArray(memoryStore.delegateSubmissions)
        ? memoryStore.delegateSubmissions
        : [];
      const communityDelegates = Array.isArray(memoryStore.communityDelegates)
        ? memoryStore.communityDelegates
        : [];
      const regCodes = Array.isArray(memoryStore.delegateRegistrationCodes)
        ? memoryStore.delegateRegistrationCodes
        : [];
      const voters = Array.isArray(memoryStore.voters) ? memoryStore.voters : [];

      const electionMap = new Map<string, any>();
      for (const e of elections) {
        if (e?.id) electionMap.set(String(e.id), e);
        if (e?._id) electionMap.set(String(e._id), e);
      }

      const matchesElection = (eid?: string | null) => {
        if (!electionFilter || electionFilter === 'all') return true;
        return String(eid || '') === electionFilter;
      };

      const cardMap = new Map<string, any>();
      for (const c of scratchCards) {
        if (c?.id) cardMap.set(String(c.id), c);
      }

      const scratchReqMap = new Map<string, any>();
      for (const r of scratchRequests) {
        if (r?.id) scratchReqMap.set(String(r.id), r);
      }

      const subMap = new Map<string, any>();
      for (const s of delegateSubmissions) {
        if (s?.id) subMap.set(String(s.id), s);
      }

      const codeMap = new Map<string, any>();
      for (const rc of regCodes) {
        if (rc?.id) codeMap.set(String(rc.id), rc);
      }

      // Compute election-scoped live metrics (exact 13 metrics required)
      const scopedScratchReqs = scratchRequests.filter((r: any) => r && matchesElection(r.electionId));
      const scopedScratchAllocs = scratchAllocations.filter((a: any) => a && matchesElection(a.electionId));
      const scopedScratchCards = scratchCards.filter((c: any) => c && matchesElection(c.electionId));
      const scopedSubs = delegateSubmissions.filter(
        (s: any) => s && s.status !== 'draft' && matchesElection(s.electionId)
      );
      const scopedDelegates = communityDelegates.filter(
        (d: any) => d && d.approvalStatus !== 'draft' && matchesElection(d.electionId)
      );
      const scopedCodes = regCodes.filter((c: any) => c && matchesElection(c.electionId));
      const scopedVoters = voters.filter(
        (v: any) => v && !v.isCandidateVoter && (!v.electionId || matchesElection(v.electionId))
      );

      const metrics = {
        totalDelegatesSubmittedByTeamLeads: scopedScratchAllocs.length + scopedDelegates.length,
        requestsAwaitingApproval:
          scopedScratchReqs.filter((r: any) => r.status === 'PENDING_ADMIN_APPROVAL').length +
          scopedSubs.filter((s: any) => s.status === 'pending_review').length,
        approvedRequests:
          scopedScratchReqs.filter((r: any) =>
            ['APPROVED', 'PARTIALLY_APPROVED', 'APPROVED_PENDING_SMS', 'SMS_DISTRIBUTION_COMPLETED'].includes(
              String(r.status || '')
            )
          ).length +
          scopedSubs.filter((s: any) =>
            ['approved', 'partially_approved'].includes(String(s.status || ''))
          ).length,
        rejectedRequests:
          scopedScratchReqs.filter((r: any) => r.status === 'REJECTED').length +
          scopedSubs.filter((s: any) => s.status === 'rejected').length,
        scratchCardsGenerated: scopedScratchCards.length,
        scratchCardsAwaitingDistribution: scopedScratchAllocs.filter((a: any) => {
          const c = cardMap.get(String(a.cardId));
          const cardState = String(c?.status || 'PENDING_APPROVAL');
          const smsState = String(a.smsStatus || 'not_sent').toLowerCase();
          return (
            cardState !== 'REVOKED' &&
            cardState !== 'USED' &&
            !['submitted', 'sent', 'delivered'].includes(smsState)
          );
        }).length,
        scratchCardsSent: scopedScratchAllocs.filter((a: any) =>
          ['submitted', 'sent', 'delivered'].includes(String(a.smsStatus || '').toLowerCase())
        ).length,
        scratchCardsUsed: scopedScratchCards.filter((c: any) => c.status === 'USED').length,
        registrationInvitationsGenerated: scopedCodes.length,
        registrationInvitationsSent: scopedDelegates.filter((d: any) =>
          ['sent', 'delivered'].includes(String(d.smsStatus || '').toLowerCase()) ||
          ['sent', 'used'].includes(String(d.codeStatus || '').toLowerCase())
        ).length,
        registrationInvitationsUsed: scopedCodes.filter((c: any) => Boolean(c.isUsed)).length,
        votersSelfRegistered: scopedVoters.filter(
          (v: any) =>
            String(v.registrationSource || v.registration_source || '').toUpperCase() ===
            'COMMUNITY_DELEGATE'
        ).length,
        votersRegisteredByOfficeStaff: scopedVoters.filter((v: any) => {
          const src = String(v.registrationSource || v.registration_source || '').toUpperCase();
          return src === 'STAFF_DESK' || src === 'ADMIN_PORTAL' || src === 'BATCH_IMPORT';
        }).length,
      };

      // Build unified searchable ledger rows
      const ledger: any[] = [];

      for (const alloc of scopedScratchAllocs) {
        const reqRec = scratchReqMap.get(String(alloc.requestId));
        const card = cardMap.get(String(alloc.cardId));
        const elec = electionMap.get(String(alloc.electionId));
        ledger.push({
          id: `scalloc-${alloc.id}`,
          recordKind: 'scratch_card_delegate',
          credentialType: card?.credentialType || 'PHONE_LINKED_SCRATCH_CARD',
          electionId: String(alloc.electionId || ''),
          electionTitle: elec?.title || reqRec?.electionTitle || 'Official Election',
          teamLeadId: String(alloc.teamLeadId || ''),
          teamLeadName: reqRec?.teamLeadName || card?.teamLeadName || 'Team Lead',
          delegateName: String(alloc.delegateName || ''),
          phone: String(alloc.normalizedPhone || alloc.phone || ''),
          requestReference: String(reqRec?.requestReference || alloc.requestId || ''),
          approvalStatus: String(
            alloc.approvalStatus ||
              (reqRec?.status === 'REJECTED'
                ? 'rejected'
                : reqRec?.status === 'PENDING_ADMIN_APPROVAL'
                ? 'pending'
                : 'approved')
          ),
          credentialStatus: String(card?.status || 'PENDING_APPROVAL'),
          smsStatus: String(alloc.smsStatus || 'not_sent').toLowerCase(),
          registrationStatus: card?.status === 'USED' ? 'voted' : 'scratch_card_allocated',
          maskedSerial: card?.maskedSerial || 'GVOX••••••',
          createdAt: alloc.createdAt || '',
          updatedAt: alloc.updatedAt || alloc.createdAt || '',
        });
      }

      for (const del of scopedDelegates) {
        const sub = subMap.get(String(del.submissionId));
        const code = del.codeId ? codeMap.get(String(del.codeId)) : null;
        const elec = electionMap.get(String(del.electionId));
        ledger.push({
          id: `del-${del.id}`,
          recordKind: 'registration_invitation',
          credentialType: 'REGISTRATION_INVITATION',
          electionId: String(del.electionId || ''),
          electionTitle: elec?.title || del.electionTitle || sub?.electionTitle || 'Official Election',
          teamLeadId: String(del.teamLeadId || ''),
          teamLeadName: String(del.teamLeadName || sub?.teamLeadName || 'Team Lead'),
          delegateName: String(del.fullName || ''),
          phone: String(del.normalizedPhone || del.phone || ''),
          email: del.email || undefined,
          department: del.department || del.community || undefined,
          requestReference: String(del.submissionReference || sub?.submissionReference || ''),
          approvalStatus: String(del.approvalStatus || 'pending'),
          credentialStatus: String(
            code ? (code.isUsed ? 'USED' : code.isRevoked ? 'REVOKED' : 'ISSUED') : del.codeStatus || 'not_generated'
          ),
          smsStatus: String(del.smsStatus || 'not_sent').toLowerCase(),
          registrationStatus: String(del.registrationStatus || 'awaiting_approval').toLowerCase(),
          linkedVoterId: del.linkedVoterId || undefined,
          maskedSerial: del.codeMaskedPrefix || undefined,
          createdAt: del.createdAt || '',
          updatedAt: del.updatedAt || del.createdAt || '',
        });
      }

      for (const card of scopedScratchCards) {
        if (card.allocationId || card.requestId) continue; // Already shown under Team Lead delegate allocations
        const elec = electionMap.get(String(card.electionId));
        ledger.push({
          id: `bulksc-${card.id}`,
          recordKind: 'bulk_scratch_card',
          credentialType: card.credentialType || 'SCRATCH_CARD_ONLY',
          electionId: String(card.electionId || ''),
          electionTitle: elec?.title || 'Official Election',
          delegateName: 'Anonymous Bulk Scratch Card',
          phone: 'N/A (No Phone Attached)',
          requestReference: String(card.batchId || ''),
          approvalStatus: 'approved',
          credentialStatus: String(card.status || 'UNUSED'),
          smsStatus: 'not_applicable',
          registrationStatus: card.status === 'USED' ? 'voted' : 'ready_for_poll',
          maskedSerial: card.maskedSerial || 'GVOX••••••',
          createdAt: card.createdAt || '',
          updatedAt: card.usedAt || card.revokedAt || card.createdAt || '',
        });
      }

      for (const voter of scopedVoters) {
        const src = String(voter.registrationSource || voter.registration_source || '').toUpperCase();
        if (src === 'COMMUNITY_DELEGATE') continue; // Already tracked via delegate invitation row above
        const elec = electionMap.get(String(voter.electionId || ''));
        ledger.push({
          id: `vtr-${voter.id}`,
          recordKind: 'office_voter',
          credentialType: voter.credentialType || 'NORMAL_VOTER_LOGIN',
          electionId: String(voter.electionId || ''),
          electionTitle: elec?.title || 'Official Election',
          delegateName: String(voter.fullName || voter.name || ''),
          phone: String(voter.phoneNumber || voter.phone || ''),
          email: voter.email || undefined,
          department: voter.department || voter.constituency || undefined,
          requestReference: String(voter.registrationReceiptRef || voter.voterId || ''),
          approvalStatus: voter.status === 'pending_approval' ? 'pending' : 'approved',
          credentialStatus: voter.hasVoted
            ? 'USED'
            : voter.credentialsActive
            ? 'ACTIVE'
            : 'INACTIVE',
          smsStatus: String(voter.registrationSmsStatus || 'pending').toLowerCase(),
          registrationStatus: voter.hasVoted ? 'voted' : 'registered',
          linkedVoterId: voter.voterId,
          registeredBy: voter.registeredByStaffName || voter.registrationOfficer || 'Office Staff',
          createdAt: voter.registeredAt || voter.registrationDate || '',
          updatedAt: voter.registeredAt || '',
        });
      }

      const filteredRecords = ledger
        .filter((row) => {
          if (teamLeadFilter && teamLeadFilter !== 'all' && row.teamLeadId !== teamLeadFilter) {
            return false;
          }
          if (
            registrationStatusFilter &&
            registrationStatusFilter !== 'all' &&
            row.registrationStatus.toLowerCase() !== registrationStatusFilter &&
            row.approvalStatus.toLowerCase() !== registrationStatusFilter
          ) {
            return false;
          }
          if (
            cardStatusFilter &&
            cardStatusFilter !== 'ALL' &&
            row.credentialStatus.toUpperCase() !== cardStatusFilter
          ) {
            return false;
          }
          if (
            smsStatusFilter &&
            smsStatusFilter !== 'all' &&
            row.smsStatus.toLowerCase() !== smsStatusFilter
          ) {
            return false;
          }
          if (credentialTypeFilter && credentialTypeFilter !== 'ALL') {
            const rowType = String(row.credentialType || '').toUpperCase();
            const matchesAlias =
              rowType === credentialTypeFilter ||
              (credentialTypeFilter === 'VOTING_PIN' &&
                (rowType === 'NORMAL_VOTER_LOGIN' || rowType === 'VOTING_PIN')) ||
              (credentialTypeFilter === 'DELEGATE_ACCESS_CODE' &&
                (rowType === 'REGISTRATION_INVITATION' || rowType === 'DELEGATE_ACCESS_CODE'));
            if (!matchesAlias) return false;
          }
          if (searchFilter) {
            const hay = [
              row.delegateName,
              row.phone,
              row.email,
              row.teamLeadName,
              row.requestReference,
              row.linkedVoterId,
              row.maskedSerial,
              row.electionTitle,
              row.department,
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            if (!hay.includes(searchFilter)) return false;
          }
          return true;
        })
        .sort(
          (a, b) =>
            new Date(b.updatedAt || b.createdAt || 0).getTime() -
            new Date(a.updatedAt || a.createdAt || 0).getTime()
        );

      return res.json({
        success: true,
        metrics,
        filters: {
          elections: elections.map((e: any) => ({
            id: String(e.id || e._id || ''),
            title: String(e.title || ''),
            votingAuthMode: e.votingAuthMode || 'registered_voters',
            votingMethodLabel: getVotingMethodLabel(e.votingAuthMode || 'registered_voters'),
            status: String(e.status || 'draft'),
          })),
          teamLeads: teamLeads.map((t: any) => ({
            id: String(t.id),
            fullName: String(t.fullName || ''),
            community: String(t.community || ''),
          })),
        },
        records: filteredRecords.slice(0, 500),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'Failed to load credential management overview.',
      });
    }
  });

  return router;
}
