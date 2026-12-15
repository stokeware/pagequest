import { beforeEach, describe, expect, it, vi } from 'vitest'

const memberAccessMocks = vi.hoisted(() => ({
    prisma: {
        campaign: {
            findMany: vi.fn(),
        },
        campaignParticipant: {
            createMany: vi.fn(),
        },
        invitation: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
        },
    },
}))

vi.mock('@/lib/prisma', () => ({
    prisma: memberAccessMocks.prisma,
}))

import {
    enrollAcceptedMembersInCampaign,
    enrollMemberInOpenCampaigns,
} from '@/lib/member-access'

const { prisma } = memberAccessMocks
const now = new Date('2026-12-14T18:00:00.000Z')

describe('enrollAcceptedMembersInCampaign', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        prisma.campaignParticipant.createMany.mockResolvedValue({ count: 2 })
    })

    it('adds every accepted member to a published campaign', async () => {
        prisma.invitation.findMany.mockResolvedValue([
            { acceptedByUserId: 'user-1' },
            { acceptedByUserId: 'user-2' },
        ])

        const count = await enrollAcceptedMembersInCampaign(prisma as never, {
            campaignId: 'campaign-dec',
            now,
            status: 'SCHEDULED',
        })

        expect(count).toBe(2)
        expect(prisma.invitation.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    acceptedByUserId: { not: null },
                    status: 'ACCEPTED',
                },
            })
        )
        expect(prisma.campaignParticipant.createMany).toHaveBeenCalledWith({
            data: [
                { campaignId: 'campaign-dec', joinedAt: now, userId: 'user-1' },
                { campaignId: 'campaign-dec', joinedAt: now, userId: 'user-2' },
            ],
            skipDuplicates: true,
        })
    })

    it('does nothing for a draft or finished campaign', async () => {
        for (const status of ['DRAFT', 'COMPLETED', 'ARCHIVED'] as const) {
            const count = await enrollAcceptedMembersInCampaign(
                prisma as never,
                { campaignId: 'campaign-dec', now, status }
            )

            expect(count).toBe(0)
        }

        expect(prisma.invitation.findMany).not.toHaveBeenCalled()
        expect(prisma.campaignParticipant.createMany).not.toHaveBeenCalled()
    })

    it('skips the insert when there are no accepted members', async () => {
        prisma.invitation.findMany.mockResolvedValue([])

        const count = await enrollAcceptedMembersInCampaign(prisma as never, {
            campaignId: 'campaign-dec',
            now,
            status: 'ACTIVE',
        })

        expect(count).toBe(0)
        expect(prisma.campaignParticipant.createMany).not.toHaveBeenCalled()
    })
})

describe('enrollMemberInOpenCampaigns', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        prisma.campaignParticipant.createMany.mockResolvedValue({ count: 1 })
    })

    it('adds an accepted member to open campaigns they are missing from', async () => {
        prisma.invitation.findFirst.mockResolvedValue({ id: 'invitation-1' })
        prisma.campaign.findMany.mockResolvedValue([
            { id: 'campaign-dec', participants: [] },
            { id: 'campaign-other', participants: [{ id: 'participant-1' }] },
        ])

        const count = await enrollMemberInOpenCampaigns('user-1', now)

        expect(count).toBe(1)
        expect(prisma.campaign.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    archivedAt: null,
                    publishedAt: { not: null },
                    status: { in: ['ACTIVE', 'SCHEDULED'] },
                    visibility: 'INVITE_ONLY',
                },
            })
        )
        expect(prisma.campaignParticipant.createMany).toHaveBeenCalledWith({
            data: [
                { campaignId: 'campaign-dec', joinedAt: now, userId: 'user-1' },
            ],
            skipDuplicates: true,
        })
    })

    it('does not write when the member is already enrolled everywhere', async () => {
        prisma.invitation.findFirst.mockResolvedValue({ id: 'invitation-1' })
        prisma.campaign.findMany.mockResolvedValue([
            { id: 'campaign-dec', participants: [{ id: 'participant-1' }] },
        ])

        expect(await enrollMemberInOpenCampaigns('user-1', now)).toBe(0)
        expect(prisma.campaignParticipant.createMany).not.toHaveBeenCalled()
    })

    it('does not enroll a user without an accepted invitation', async () => {
        prisma.invitation.findFirst.mockResolvedValue(null)
        prisma.campaign.findMany.mockResolvedValue([
            { id: 'campaign-dec', participants: [] },
        ])

        expect(await enrollMemberInOpenCampaigns('user-1', now)).toBe(0)
        expect(prisma.campaignParticipant.createMany).not.toHaveBeenCalled()
    })
})
