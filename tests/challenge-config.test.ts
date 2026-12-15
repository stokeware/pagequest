import { describe, expect, it, vi } from 'vitest'

import {
    buildPersonalGoalChallengeTitle,
    filterChallengesForCompetitorView,
    isCompetitorChallengeTemplateEnabled,
    personalGoalTemplateTitle,
    selectCompetitorCampaignChallenges,
    syncParticipantChallengeSources,
} from '@/lib/challenge-config'

describe('challenge config helpers', () => {
    it('builds a unique stored title for personal goal instances', () => {
        expect(
            buildPersonalGoalChallengeTitle('Alice Redwood', 'participant-1')
        ).toBe("Alice Redwood's Personal Goal (participant-1)")
    })

    it('does not reuse the personal goal template title for instances', () => {
        expect(
            buildPersonalGoalChallengeTitle('Alice Redwood', 'participant-1')
        ).not.toBe(personalGoalTemplateTitle)
    })

    it('shows only the current participant personal goal and hides their own recommendation', () => {
        const visibleChallenges = filterChallengesForCompetitorView(
            [
                {
                    id: 'admin-1',
                    isActive: true,
                    kind: 'ADMIN',
                    ownerParticipantId: null,
                    title: 'Library visit',
                },
                {
                    id: 'goal-mine',
                    isActive: true,
                    kind: 'PERSONAL_GOAL_INSTANCE',
                    ownerParticipantId: 'participant-1',
                    title: "Alice's Personal Goal (participant-1)",
                },
                {
                    id: 'goal-other',
                    isActive: true,
                    kind: 'PERSONAL_GOAL_INSTANCE',
                    ownerParticipantId: 'participant-2',
                    title: "Bob's Personal Goal (participant-2)",
                },
                {
                    id: 'recommendation-1',
                    isActive: true,
                    kind: 'RECOMMENDATION_INSTANCE',
                    ownerParticipantId: 'participant-1',
                    title: "Alice's Recommendation: Dune",
                },
                {
                    id: 'recommendation-2',
                    isActive: true,
                    kind: 'RECOMMENDATION_INSTANCE',
                    ownerParticipantId: 'participant-2',
                    title: "Bob's Recommendation: Dune",
                },
                {
                    id: 'inactive-admin',
                    isActive: false,
                    kind: 'ADMIN',
                    ownerParticipantId: null,
                    title: 'Archived challenge',
                },
            ],
            'participant-1'
        )

        expect(visibleChallenges.map((challenge) => challenge.id)).toEqual([
            'admin-1',
            'goal-mine',
            'recommendation-2',
        ])
    })

    it('hides personal goal instances when no campaign participant is linked', () => {
        const visibleChallenges = filterChallengesForCompetitorView(
            [
                {
                    id: 'goal-mine',
                    isActive: true,
                    kind: 'PERSONAL_GOAL_INSTANCE',
                    ownerParticipantId: 'participant-1',
                    title: "Alice's Personal Goal (participant-1)",
                },
                {
                    id: 'admin-1',
                    isActive: true,
                    kind: 'ADMIN',
                    ownerParticipantId: null,
                    title: 'Library visit',
                },
            ],
            null
        )

        expect(visibleChallenges.map((challenge) => challenge.id)).toEqual([
            'admin-1',
        ])
    })
})

function buildChallenge(
    id: string,
    kind:
        | 'ADMIN'
        | 'PERSONAL_GOAL_INSTANCE'
        | 'PERSONAL_GOAL_TEMPLATE'
        | 'RECOMMENDATION_INSTANCE'
        | 'RECOMMENDATION_TEMPLATE',
    pointValue = '0',
    pageMinuteMultiplier = '0'
) {
    return { id, kind, pageMinuteMultiplier, pointValue }
}

function buildSyncClient(recommendationTemplate: {
    pageMinuteMultiplier: string
    pointValue: string
}) {
    const upsert = vi.fn(async (args: { create: { kind: string } }) => {
        switch (args.create.kind) {
            case 'RECOMMENDATION_TEMPLATE':
                return {
                    id: 'recommendation-template',
                    ...recommendationTemplate,
                }
            case 'PERSONAL_GOAL_TEMPLATE':
                return {
                    id: 'personal-goal-template',
                    pageMinuteMultiplier: '0',
                    pointValue: '5',
                }
            default:
                return { id: `${args.create.kind.toLowerCase()}-1` }
        }
    })

    return {
        challenge: { upsert },
        participantChallengeSource: { deleteMany: vi.fn(), upsert: vi.fn() },
    }
}

const syncInput = {
    campaignId: 'campaign-dec',
    campaignParticipantId: 'participant-1',
    participantLabel: 'Sam',
    personalGoalTitle: 'Middlemarch',
    recommendationTitle: 'Piranesi',
}

describe('competitor challenge templates', () => {
    it('treats a template worth no points and no multiplier as turned off', () => {
        expect(
            isCompetitorChallengeTemplateEnabled({
                pageMinuteMultiplier: '0',
                pointValue: '0',
            })
        ).toBe(false)
        expect(
            isCompetitorChallengeTemplateEnabled({
                pageMinuteMultiplier: '0',
                pointValue: '5',
            })
        ).toBe(true)
        expect(
            isCompetitorChallengeTemplateEnabled({
                pageMinuteMultiplier: '0.5',
                pointValue: '0',
            })
        ).toBe(true)
        expect(isCompetitorChallengeTemplateEnabled(null)).toBe(false)
    })

    it('drops templates and recommendation instances when recommendations are off', () => {
        const selection = selectCompetitorCampaignChallenges([
            buildChallenge('admin-1', 'ADMIN', '3'),
            buildChallenge('goal-1', 'PERSONAL_GOAL_INSTANCE'),
            buildChallenge('recommendation-1', 'RECOMMENDATION_INSTANCE'),
            buildChallenge(
                'recommendation-template',
                'RECOMMENDATION_TEMPLATE'
            ),
        ])

        expect(selection.recommendationsEnabled).toBe(false)
        expect(selection.challenges.map((challenge) => challenge.id)).toEqual([
            'admin-1',
            'goal-1',
        ])
    })

    it('keeps recommendation instances when recommendations are worth points', () => {
        const selection = selectCompetitorCampaignChallenges([
            buildChallenge('goal-1', 'PERSONAL_GOAL_INSTANCE'),
            buildChallenge('recommendation-1', 'RECOMMENDATION_INSTANCE'),
            buildChallenge(
                'recommendation-template',
                'RECOMMENDATION_TEMPLATE',
                '2'
            ),
        ])

        expect(selection.recommendationsEnabled).toBe(true)
        expect(selection.challenges.map((challenge) => challenge.id)).toEqual([
            'goal-1',
            'recommendation-1',
        ])
    })

    it('does not create a recommendation challenge when recommendations are off', async () => {
        const client = buildSyncClient({
            pageMinuteMultiplier: '0',
            pointValue: '0',
        })

        const result = await syncParticipantChallengeSources(
            client as never,
            syncInput
        )
        const createdKinds = client.challenge.upsert.mock.calls.map(
            ([args]) => args.create.kind
        )

        expect(result.recommendationChallenge).toBeNull()
        expect(createdKinds).not.toContain('RECOMMENDATION_INSTANCE')
        expect(createdKinds).toContain('PERSONAL_GOAL_INSTANCE')
        expect(client.participantChallengeSource.upsert).toHaveBeenCalledTimes(
            1
        )
    })

    it('creates a recommendation challenge when recommendations are worth points', async () => {
        const client = buildSyncClient({
            pageMinuteMultiplier: '0',
            pointValue: '2',
        })

        const result = await syncParticipantChallengeSources(
            client as never,
            syncInput
        )
        const createdKinds = client.challenge.upsert.mock.calls.map(
            ([args]) => args.create.kind
        )

        expect(result.recommendationChallenge).toEqual({
            id: 'recommendation_instance-1',
        })
        expect(createdKinds).toContain('RECOMMENDATION_INSTANCE')
        expect(client.participantChallengeSource.upsert).toHaveBeenCalledTimes(
            2
        )
    })
})
