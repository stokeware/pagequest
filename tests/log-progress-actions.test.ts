import { beforeEach, describe, expect, it, vi } from 'vitest'

const actionMocks = vi.hoisted(() => ({
    findUnique: vi.fn(),
    requireAuthenticatedActionUser: vi.fn(),
    transaction: vi.fn(),
}))

vi.mock('next/cache', () => ({
    revalidatePath: vi.fn(),
}))

vi.mock('@/lib/auth/session', () => ({
    requireAuthenticatedActionUser: actionMocks.requireAuthenticatedActionUser,
}))

vi.mock('@/lib/prisma', () => ({
    prisma: {
        $transaction: actionMocks.transaction,
        campaignParticipant: {
            findUnique: actionMocks.findUnique,
        },
    },
}))

import { saveCampaignWorkspaceAction } from '@/app/(competitor)/log-progress/actions'

describe('log progress actions', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        actionMocks.requireAuthenticatedActionUser.mockResolvedValue({
            id: 'user-1',
        })
    })

    it('rejects workspace changes after the campaign ends', async () => {
        actionMocks.findUnique.mockResolvedValue({
            campaign: {
                endAt: new Date('2026-05-15T18:00:00.000Z'),
                status: 'COMPLETED',
            },
            campaignId: 'campaign-1',
            id: 'participant-1',
            removedAt: null,
            userId: 'user-1',
            user: {
                email: 'reader@example.com',
                name: 'Reader',
            },
        })

        const result = await saveCampaignWorkspaceAction({
            campaignParticipantId: 'participant-1',
            workspaceState: {
                personalGoalTitle: 'The Giver',
                progressRows: [],
                recommendationTitle: 'Gathering Blue',
            },
        })

        expect(result).toEqual({
            detail: 'campaign-ended',
            message: 'This campaign has ended and is now read only.',
            outcome: 'error',
        })
        expect(actionMocks.transaction).not.toHaveBeenCalled()
    })

    describe('before the campaign starts', () => {
        const goalBookRow = {
            bookName: 'Middlemarch',
            challengeId: 'goal-1',
            completed: false,
            id: 'progress-row-personal-goal',
            minutes: '',
            pages: '',
            rowType: 'PERSONAL_GOAL' as const,
        }

        beforeEach(() => {
            actionMocks.findUnique.mockResolvedValue({
                campaign: {
                    endAt: new Date('2099-01-31T05:59:59.999Z'),
                    startAt: new Date('2099-01-01T06:00:00.000Z'),
                    status: 'SCHEDULED',
                },
                campaignId: 'campaign-1',
                id: 'participant-1',
                removedAt: null,
                userId: 'user-1',
                user: {
                    email: 'reader@example.com',
                    name: 'Reader',
                },
            })
        })

        it('saves a goal book choice', async () => {
            const workspaceState = {
                personalGoalTitle: 'Middlemarch',
                progressRows: [goalBookRow],
                recommendationTitle: '',
            }
            actionMocks.transaction.mockResolvedValue(workspaceState)

            const result = await saveCampaignWorkspaceAction({
                campaignParticipantId: 'participant-1',
                workspaceState,
            })

            expect(result.outcome).toBe('success')
            expect(actionMocks.transaction).toHaveBeenCalledTimes(1)
        })

        it.each([
            ['pages on the goal book', { ...goalBookRow, pages: '40' }],
            ['minutes on the goal book', { ...goalBookRow, minutes: '15' }],
            ['a finished goal book', { ...goalBookRow, completed: true }],
            [
                'another book',
                {
                    ...goalBookRow,
                    bookName: 'Piranesi',
                    id: 'progress-row-2',
                    rowType: 'STANDARD' as const,
                },
            ],
        ])('rejects %s', async (_label, row) => {
            const result = await saveCampaignWorkspaceAction({
                campaignParticipantId: 'participant-1',
                workspaceState: {
                    personalGoalTitle: 'Middlemarch',
                    progressRows: [goalBookRow, row],
                    recommendationTitle: '',
                },
            })

            expect(result).toMatchObject({
                detail: 'campaign-not-started',
                outcome: 'error',
            })
            expect(actionMocks.transaction).not.toHaveBeenCalled()
        })
    })

    it('returns an error instead of throwing when the save fails', async () => {
        const consoleError = vi
            .spyOn(console, 'error')
            .mockImplementation(() => undefined)
        actionMocks.findUnique.mockResolvedValue({
            campaign: {
                endAt: new Date('2099-01-31T05:59:59.999Z'),
                startAt: new Date('2020-01-01T06:00:00.000Z'),
                status: 'ACTIVE',
            },
            campaignId: 'campaign-1',
            id: 'participant-1',
            removedAt: null,
            userId: 'user-1',
            user: {
                email: 'reader@example.com',
                name: 'Reader',
            },
        })
        actionMocks.transaction.mockRejectedValue(new Error('connection reset'))

        const result = await saveCampaignWorkspaceAction({
            campaignParticipantId: 'participant-1',
            workspaceState: {
                personalGoalTitle: 'Middlemarch',
                progressRows: [],
                recommendationTitle: '',
            },
        })

        expect(result).toMatchObject({
            detail: 'save-failed',
            outcome: 'error',
        })
        expect(consoleError).toHaveBeenCalled()
        consoleError.mockRestore()
    })
})
