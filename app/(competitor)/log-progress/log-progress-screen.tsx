'use client'
import type { ChallengeKind } from '@prisma/client'
import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'

import { Button, Card, CardContent, FormField, Input } from '@/components/ui'
import {
    calculateCampaignWorkspaceRowPoints,
    setCampaignWorkspaceRowCompletion,
} from '@/lib/campaign-workspace'
import { sortChallengesForCompetitorView } from '@/lib/challenge-config'
import { cn } from '@/lib/utils'

import { saveCampaignWorkspaceAction } from './actions'
import {
    type CampaignWorkspaceState,
    type PersistedProgressRow,
    workspaceSaveFailedMessage,
} from './workspace-state'

export type LogProgressCampaignChallenge = {
    achieved: boolean
    id: string
    kind: ChallengeKind
    ownedByCurrentParticipant: boolean
    pageMinuteMultiplier: number
    pointValue: number
    sourceBookTitle: string | null
    title: string
}

export type LogProgressViewModel = {
    campaignDateRange: string | null
    campaignParticipantId: string | null
    campaignChallenges: LogProgressCampaignChallenge[]
    campaignName: string
    isReadOnly: boolean
    progressOpensOn: string | null
    recommendationsEnabled: boolean
    progressScoring: {
        pointsPerBook: number
        pointsPerMinute: number
        pointsPerPage: number
    }
    workspaceState: CampaignWorkspaceState
}

export type ProgressRow = PersistedProgressRow

type LogProgressTabId = 'challenges' | 'progress'

const statusBannerClassName = [
    'rounded-lg border border-[rgba(64,105,124,0.3)] bg-[rgba(64,105,124,0.1)] px-4 py-3',
    'text-center text-sm font-medium text-foreground',
].join(' ')

const selectClassName = [
    'h-10 w-full rounded-[calc(var(--radius-lg)-2px)] border border-input bg-card/72 px-3 py-2',
    'text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] outline-none transition-[border-color,background-color,box-shadow]',
    'focus-visible:border-ring focus-visible:bg-background focus-visible:ring-3 focus-visible:ring-ring/50',
    'disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50',
].join(' ')

const checkboxClassName = [
    'h-5 w-5 rounded border border-input bg-card/72',
    'accent-[color:var(--button-primary-bg)] outline-none transition-[border-color,box-shadow]',
    'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
    'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
].join(' ')

const rowActionButtonClassName =
    'h-10 min-w-20 rounded-[calc(var(--radius-lg)-2px)]'

const tabLabels: Array<{
    id: LogProgressTabId
    label: string
}> = [
    {
        id: 'progress',
        label: 'Progress',
    },
    {
        id: 'challenges',
        label: 'Challenges',
    },
]

export function getAvailableProgressChallenges({
    campaignChallenges,
    progressRows,
    rowId,
}: {
    campaignChallenges: LogProgressCampaignChallenge[]
    progressRows: ProgressRow[]
    rowId: string
}) {
    const currentRow = progressRows.find((row) => row.id === rowId)

    if (!currentRow) {
        return []
    }

    const selectedChallengeIds = new Set(
        progressRows.flatMap((row) =>
            row.id !== rowId && row.challengeId ? [row.challengeId] : []
        )
    )

    if (currentRow.rowType === 'PERSONAL_GOAL') {
        return campaignChallenges.filter(
            (challenge) => challenge.kind === 'PERSONAL_GOAL_INSTANCE'
        )
    }

    return sortChallengesForCompetitorView(
        campaignChallenges.filter((challenge) => {
            if (selectedChallengeIds.has(challenge.id)) {
                return false
            }

            if (challenge.kind === 'PERSONAL_GOAL_INSTANCE') {
                return false
            }

            if (challenge.kind === 'RECOMMENDATION_INSTANCE') {
                return !challenge.ownedByCurrentParticipant
            }

            return true
        })
    )
}

type LogProgressScreenProps = LogProgressViewModel & {
    initialActiveTab?: LogProgressTabId
}

export function LogProgressScreen({
    campaignDateRange,
    campaignParticipantId,
    campaignChallenges,
    campaignName,
    initialActiveTab,
    isReadOnly,
    progressOpensOn,
    progressScoring,
    recommendationsEnabled,
    workspaceState,
}: LogProgressScreenProps) {
    const router = useRouter()
    const initialProgressRows = ensurePersonalGoalRow(
        workspaceState.progressRows.length > 0
            ? workspaceState.progressRows
            : [createEmptyProgressRow(1)],
        campaignChallenges,
        workspaceState.personalGoalTitle
    )
    const isProgressReadOnly = isReadOnly || progressOpensOn !== null
    const [activeTab, setActiveTab] = useState<LogProgressTabId>(
        initialActiveTab ?? (progressOpensOn ? 'challenges' : 'progress')
    )
    const [recommendationTitle, setRecommendationTitle] = useState(
        workspaceState.recommendationTitle
    )
    const [personalGoalTitle, setPersonalGoalTitle] = useState(
        workspaceState.personalGoalTitle
    )
    const [progressRows, setProgressRows] =
        useState<ProgressRow[]>(initialProgressRows)
    const [nextProgressRowNumber, setNextProgressRowNumber] = useState(
        getNextProgressRowNumber(workspaceState.progressRows)
    )
    const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(
        null
    )
    const [savedWorkspaceStateKey, setSavedWorkspaceStateKey] = useState(() =>
        serializeWorkspaceState(
            buildWorkspaceState({
                campaignChallenges,
                personalGoalTitle: workspaceState.personalGoalTitle,
                progressRows: initialProgressRows,
                recommendationTitle: workspaceState.recommendationTitle,
            })
        )
    )
    const [pendingSaveTarget, setPendingSaveTarget] =
        useState<LogProgressTabId | null>(null)
    const [isPending, startTransition] = useTransition()
    const baseId = useId()
    const currentWorkspaceState = buildWorkspaceState({
        campaignChallenges,
        personalGoalTitle,
        progressRows,
        recommendationTitle,
    })
    const hasUnsavedChanges =
        serializeWorkspaceState(currentWorkspaceState) !==
        savedWorkspaceStateKey

    const updateProgressRows = (
        updater: ProgressRow[] | ((rows: ProgressRow[]) => ProgressRow[]),
        nextPersonalGoalTitle = personalGoalTitle
    ) => {
        setProgressRows((currentRows) => {
            const updatedRows =
                typeof updater === 'function' ? updater(currentRows) : updater

            return sanitizeProgressRows(
                updatedRows,
                campaignChallenges,
                nextPersonalGoalTitle
            )
        })
    }

    const persistWorkspace = (saveTarget: LogProgressTabId) => {
        setSaveErrorMessage(null)
        setPendingSaveTarget(saveTarget)

        startTransition(async () => {
            const result = await saveCampaignWorkspaceAction({
                campaignParticipantId,
                workspaceState: currentWorkspaceState,
            }).catch(() => null)

            setPendingSaveTarget(null)

            if (!result) {
                setSaveErrorMessage(workspaceSaveFailedMessage)

                return
            }

            if (result.outcome === 'error') {
                setSaveErrorMessage(result.message)

                return
            }

            const nextRows = ensurePersonalGoalRow(
                result.workspaceState.progressRows.length > 0
                    ? result.workspaceState.progressRows
                    : [createEmptyProgressRow(nextProgressRowNumber)],
                campaignChallenges,
                result.workspaceState.personalGoalTitle
            )

            setRecommendationTitle(result.workspaceState.recommendationTitle)
            setPersonalGoalTitle(result.workspaceState.personalGoalTitle)
            setProgressRows(nextRows)
            setNextProgressRowNumber(getNextProgressRowNumber(nextRows))
            setSavedWorkspaceStateKey(
                serializeWorkspaceState(
                    buildWorkspaceState({
                        campaignChallenges,
                        personalGoalTitle:
                            result.workspaceState.personalGoalTitle,
                        progressRows: nextRows,
                        recommendationTitle:
                            result.workspaceState.recommendationTitle,
                    })
                )
            )
            router.refresh()
        })
    }

    const addProgressRow = () => {
        setSaveErrorMessage(null)
        setProgressRows((currentRows) =>
            sanitizeProgressRows(
                [...currentRows, createEmptyProgressRow(nextProgressRowNumber)],
                campaignChallenges,
                personalGoalTitle
            )
        )
        setNextProgressRowNumber((currentValue) => currentValue + 1)
    }

    const deleteProgressRow = (rowId: string) => {
        setSaveErrorMessage(null)
        setProgressRows((currentRows) => {
            const nextRows = currentRows.filter(
                (row) => row.id !== rowId || row.rowType === 'PERSONAL_GOAL'
            )

            return sanitizeProgressRows(
                nextRows.length > 0
                    ? nextRows
                    : [createEmptyProgressRow(nextProgressRowNumber)],
                campaignChallenges,
                personalGoalTitle
            )
        })

        setNextProgressRowNumber((currentValue) => currentValue + 1)
    }

    const renderProgressRowEditor = (
        row: ProgressRow,
        index: number,
        layout: 'card' | 'table'
    ) => {
        const availableChallenges = getAvailableProgressChallenges({
            campaignChallenges,
            progressRows,
            rowId: row.id,
        })
        const isPersonalGoalRow = row.rowType === 'PERSONAL_GOAL'
        const personalGoalChallenge =
            getPersonalGoalChallenge(campaignChallenges)
        const challengeValue = isPersonalGoalRow
            ? row.challengeId || '__personal-goal__'
            : row.challengeId
        const rowPoints = formatProgressPoints(
            calculateProgressRowPoints({
                campaignChallenges,
                pointsPerBook: progressScoring.pointsPerBook,
                pointsPerMinute: progressScoring.pointsPerMinute,
                pointsPerPage: progressScoring.pointsPerPage,
                row,
            })
        )

        const handleBookNameChange = (nextValue: string) => {
            if (isPersonalGoalRow) {
                setPersonalGoalTitle(nextValue)
            }

            updateProgressRows(
                (rows) =>
                    rows.map((currentRow) =>
                        currentRow.id === row.id
                            ? {
                                  ...currentRow,
                                  bookName: nextValue,
                              }
                            : currentRow
                    ),
                isPersonalGoalRow ? nextValue : personalGoalTitle
            )
        }

        const challengeSelect = (
            <select
                aria-label={`Challenge ${row.id}`}
                className={selectClassName}
                disabled={
                    isProgressReadOnly ||
                    availableChallenges.length === 0 ||
                    isPersonalGoalRow
                }
                value={challengeValue}
                onChange={(event) =>
                    updateProgressRows((rows) =>
                        rows.map((currentRow) =>
                            currentRow.id === row.id
                                ? {
                                      ...currentRow,
                                      challengeId: event.target.value,
                                  }
                                : currentRow
                        )
                    )
                }
            >
                {isPersonalGoalRow ? (
                    <option value={challengeValue}>
                        {personalGoalChallenge?.title ?? 'Personal Goal'}
                    </option>
                ) : (
                    <>
                        <option value=''>
                            {availableChallenges.length > 0
                                ? 'Select challenge'
                                : 'No challenges available'}
                        </option>

                        {availableChallenges.map((challenge) => (
                            <option key={challenge.id} value={challenge.id}>
                                {challenge.title}
                            </option>
                        ))}
                    </>
                )}
            </select>
        )

        if (layout === 'card') {
            return (
                <div
                    key={row.id}
                    className='rounded-[calc(var(--radius-lg)-2px)] border border-border/70 bg-card/60 p-4'
                >
                    <div className='flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3'>
                        <div>
                            <p className='text-sm font-semibold text-foreground'>
                                {isPersonalGoalRow
                                    ? 'Personal goal entry'
                                    : `Book ${index + 1}`}
                            </p>
                            <p className='text-xs uppercase tracking-[0.16em] text-muted-foreground'>
                                Progress entry
                            </p>
                        </div>

                        <div className='text-right'>
                            <p className='text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground'>
                                Points
                            </p>
                            <p className='text-sm font-medium text-foreground'>
                                {rowPoints}
                            </p>
                        </div>
                    </div>

                    <div className='mt-4 grid gap-4 sm:grid-cols-2'>
                        <FormField
                            label='Book name'
                            htmlFor={`${baseId}-${row.id}-book-card`}
                        >
                            <Input
                                id={`${baseId}-${row.id}-book-card`}
                                aria-label={`Book name ${row.id}`}
                                placeholder='Enter a book title'
                                disabled={isProgressReadOnly}
                                value={row.bookName}
                                onChange={(event) =>
                                    handleBookNameChange(event.target.value)
                                }
                            />
                        </FormField>

                        <FormField
                            label='Challenge'
                            htmlFor={`${baseId}-${row.id}-challenge-card`}
                        >
                            {challengeSelect}
                        </FormField>

                        <FormField
                            label='Pages'
                            htmlFor={`${baseId}-${row.id}-pages-card`}
                        >
                            <Input
                                id={`${baseId}-${row.id}-pages-card`}
                                aria-label={`Pages ${row.id}`}
                                min='0'
                                placeholder='0'
                                type='number'
                                disabled={isProgressReadOnly}
                                value={row.pages}
                                onChange={(event) =>
                                    updateProgressRows((rows) =>
                                        rows.map((currentRow) =>
                                            currentRow.id === row.id
                                                ? {
                                                      ...currentRow,
                                                      pages: event.target.value,
                                                  }
                                                : currentRow
                                        )
                                    )
                                }
                            />
                        </FormField>

                        <FormField
                            label='Minutes'
                            htmlFor={`${baseId}-${row.id}-minutes-card`}
                        >
                            <Input
                                id={`${baseId}-${row.id}-minutes-card`}
                                aria-label={`Minutes ${row.id}`}
                                min='0'
                                placeholder='0'
                                type='number'
                                disabled={isProgressReadOnly}
                                value={row.minutes}
                                onChange={(event) =>
                                    updateProgressRows((rows) =>
                                        rows.map((currentRow) =>
                                            currentRow.id === row.id
                                                ? {
                                                      ...currentRow,
                                                      minutes:
                                                          event.target.value,
                                                  }
                                                : currentRow
                                        )
                                    )
                                }
                            />
                        </FormField>
                    </div>

                    <div className='mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4'>
                        <label
                            className='flex items-center gap-3 text-sm font-medium text-foreground'
                            htmlFor={`${baseId}-${row.id}-completed-card`}
                        >
                            <input
                                id={`${baseId}-${row.id}-completed-card`}
                                aria-label={`Completed ${row.id}`}
                                checked={row.completed}
                                className={checkboxClassName}
                                disabled={isProgressReadOnly}
                                type='checkbox'
                                onChange={(event) =>
                                    updateProgressRows((rows) =>
                                        rows.map((currentRow) =>
                                            currentRow.id === row.id
                                                ? setCampaignWorkspaceRowCompletion(
                                                      {
                                                          completed:
                                                              event.target
                                                                  .checked,
                                                          row: currentRow,
                                                      }
                                                  )
                                                : currentRow
                                        )
                                    )
                                }
                            />
                            Completed
                        </label>

                        {isPersonalGoalRow || isProgressReadOnly ? null : (
                            <Button
                                type='button'
                                variant='destructive'
                                className={cn(
                                    'w-full sm:w-auto',
                                    rowActionButtonClassName
                                )}
                                onClick={() => deleteProgressRow(row.id)}
                            >
                                Delete
                            </Button>
                        )}
                    </div>
                </div>
            )
        }

        return (
            <tr
                key={row.id}
                className='border-b border-border/50 last:border-b-0'
            >
                <td className='px-3 py-3 align-top'>
                    <Input
                        aria-label={`Book name ${row.id}`}
                        placeholder='Enter a book title'
                        disabled={isProgressReadOnly}
                        value={row.bookName}
                        onChange={(event) =>
                            handleBookNameChange(event.target.value)
                        }
                    />
                </td>

                <td className='px-3 py-3 align-top'>
                    <Input
                        aria-label={`Pages ${row.id}`}
                        min='0'
                        placeholder='0'
                        type='number'
                        disabled={isProgressReadOnly}
                        value={row.pages}
                        onChange={(event) =>
                            updateProgressRows((rows) =>
                                rows.map((currentRow) =>
                                    currentRow.id === row.id
                                        ? {
                                              ...currentRow,
                                              pages: event.target.value,
                                          }
                                        : currentRow
                                )
                            )
                        }
                    />
                </td>

                <td className='px-3 py-3 align-top'>
                    <Input
                        aria-label={`Minutes ${row.id}`}
                        min='0'
                        placeholder='0'
                        type='number'
                        disabled={isProgressReadOnly}
                        value={row.minutes}
                        onChange={(event) =>
                            updateProgressRows((rows) =>
                                rows.map((currentRow) =>
                                    currentRow.id === row.id
                                        ? {
                                              ...currentRow,
                                              minutes: event.target.value,
                                          }
                                        : currentRow
                                )
                            )
                        }
                    />
                </td>

                <td className='px-3 py-3 align-top text-center'>
                    <div className='flex justify-center pt-2'>
                        <input
                            aria-label={`Completed ${row.id}`}
                            checked={row.completed}
                            className={checkboxClassName}
                            disabled={isProgressReadOnly}
                            type='checkbox'
                            onChange={(event) =>
                                updateProgressRows((rows) =>
                                    rows.map((currentRow) =>
                                        currentRow.id === row.id
                                            ? setCampaignWorkspaceRowCompletion(
                                                  {
                                                      completed:
                                                          event.target.checked,
                                                      row: currentRow,
                                                  }
                                              )
                                            : currentRow
                                    )
                                )
                            }
                        />
                    </div>
                </td>

                <td className='px-3 py-3 align-top'>{challengeSelect}</td>

                <td className='px-3 py-3 align-top text-right'>
                    <span className='block pt-2 text-sm font-medium text-muted-foreground'>
                        {rowPoints}
                    </span>
                </td>

                <td className='px-3 py-3 align-top text-right'>
                    {isPersonalGoalRow || isProgressReadOnly ? null : (
                        <Button
                            type='button'
                            variant='destructive'
                            className={rowActionButtonClassName}
                            onClick={() => deleteProgressRow(row.id)}
                        >
                            Delete
                        </Button>
                    )}
                </td>
            </tr>
        )
    }

    return (
        <div className='stack-lg'>
            <header className='surface-card rounded-[calc(var(--radius-xl)+4px)] border border-(--line-strong) bg-card/72 px-6 py-8 shadow-[0_1.25rem_3rem_rgba(64,105,124,0.12)]'>
                <h1 className='text-center text-2xl font-semibold tracking-[-0.02em] text-balance sm:text-3xl'>
                    {campaignName}
                </h1>
                {campaignDateRange ? (
                    <p className='mt-2 text-center text-xl text-muted-foreground'>
                        {campaignDateRange}
                    </p>
                ) : null}
            </header>

            {isReadOnly ? (
                <div className={statusBannerClassName} role='status'>
                    This campaign has ended. Your campaign information is read
                    only.
                </div>
            ) : null}

            {!isReadOnly && progressOpensOn ? (
                <div className={statusBannerClassName} role='status'>
                    Reading progress opens on {progressOpensOn}. You can set
                    your goal book on the Challenges tab now.
                </div>
            ) : null}

            <div className='flex justify-center'>
                <div
                    className='inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-(--line-strong) bg-card/70 p-2'
                    role='tablist'
                    aria-label='Competitor challenge and progress views'
                >
                    {tabLabels.map((tab) => {
                        const isActive = tab.id === activeTab

                        return (
                            <button
                                key={tab.id}
                                id={`${baseId}-${tab.id}-tab`}
                                type='button'
                                role='tab'
                                aria-controls={`${baseId}-${tab.id}-panel`}
                                aria-selected={isActive}
                                className={cn(
                                    'rounded-full px-4 py-2 text-sm font-semibold transition-colors',
                                    isActive
                                        ? 'bg-(--button-primary-bg) text-(--button-primary-fg) shadow-[0_0.85rem_1.8rem_rgba(202,89,47,0.18)]'
                                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                )}
                                onClick={() => setActiveTab(tab.id)}
                            >
                                {tab.label}
                            </button>
                        )
                    })}
                </div>
            </div>

            <div
                id={`${baseId}-${activeTab}-panel`}
                role='tabpanel'
                aria-labelledby={`${baseId}-${activeTab}-tab`}
            >
                {activeTab === 'challenges' ? (
                    <div className='stack-lg'>
                        <Card className='surface-card'>
                            <CardContent className='pt-6'>
                                <form className='ui-form-shell'>
                                    <div className='grid gap-4'>
                                        {recommendationsEnabled ? (
                                            <FormField
                                                label='Recommendation Book'
                                                htmlFor='recommendation-challenge'
                                            >
                                                <Input
                                                    id='recommendation-challenge'
                                                    name='recommendationChallenge'
                                                    placeholder='Enter a book title'
                                                    disabled={isReadOnly}
                                                    value={recommendationTitle}
                                                    onChange={(event) => {
                                                        setRecommendationTitle(
                                                            event.target.value
                                                        )
                                                    }}
                                                />
                                            </FormField>
                                        ) : null}

                                        <FormField
                                            label='Personal Goal Book'
                                            htmlFor='personal-goal-book'
                                        >
                                            <Input
                                                id='personal-goal-book'
                                                name='personalGoal'
                                                placeholder='Enter a book title'
                                                disabled={isReadOnly}
                                                value={personalGoalTitle}
                                                onChange={(event) => {
                                                    const nextValue =
                                                        event.target.value

                                                    setPersonalGoalTitle(
                                                        nextValue
                                                    )
                                                    updateProgressRows(
                                                        (rows) => rows,
                                                        nextValue
                                                    )
                                                }}
                                            />
                                        </FormField>
                                    </div>

                                    <div className='flex justify-end'>
                                        <Button
                                            type='button'
                                            disabled={
                                                isReadOnly ||
                                                !campaignParticipantId ||
                                                !hasUnsavedChanges ||
                                                isPending
                                            }
                                            onClick={() =>
                                                persistWorkspace('challenges')
                                            }
                                        >
                                            {isPending &&
                                            pendingSaveTarget === 'challenges'
                                                ? 'Saving...'
                                                : 'Save changes'}
                                        </Button>
                                    </div>

                                    {saveErrorMessage ? (
                                        <p className='text-sm text-destructive'>
                                            {saveErrorMessage}
                                        </p>
                                    ) : null}
                                </form>
                            </CardContent>
                        </Card>

                        <Card className='surface-card'>
                            <CardContent className='space-y-4 pt-6'>
                                <div
                                    className='hidden gap-3 border-b border-border/70 pb-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground lg:grid lg:grid-cols-[minmax(0,1.8fr)_minmax(7rem,0.45fr)_minmax(7rem,0.45fr)_minmax(5rem,0.4fr)]'
                                    role='row'
                                >
                                    <div role='columnheader'>
                                        Challenge name
                                    </div>
                                    <div role='columnheader'>Points</div>
                                    <div role='columnheader'>Multiplier</div>
                                    <div
                                        role='columnheader'
                                        className='text-center'
                                    >
                                        Achieved
                                    </div>
                                </div>

                                {campaignChallenges.length > 0 ? (
                                    <div
                                        className='space-y-4'
                                        role='table'
                                        aria-label='Campaign challenges'
                                    >
                                        {campaignChallenges.map((challenge) => (
                                            <div
                                                key={challenge.id}
                                                className='grid gap-3 rounded-[calc(var(--radius-lg)-2px)] border border-border/70 bg-card/60 p-3 lg:grid-cols-[minmax(0,1.8fr)_minmax(7rem,0.45fr)_minmax(7rem,0.45fr)_minmax(5rem,0.4fr)] lg:items-center'
                                                role='row'
                                            >
                                                <div role='cell'>
                                                    <p className='font-medium text-foreground'>
                                                        {challenge.title}
                                                    </p>
                                                </div>

                                                <div role='cell'>
                                                    <p className='text-sm text-muted-foreground'>
                                                        {formatChallengeValue(
                                                            challenge.pointValue
                                                        )}
                                                    </p>
                                                </div>

                                                <div role='cell'>
                                                    <p className='text-sm text-muted-foreground'>
                                                        {formatChallengeValue(
                                                            challenge.pageMinuteMultiplier
                                                        )}
                                                    </p>
                                                </div>

                                                <div
                                                    role='cell'
                                                    className='flex min-h-5 items-center justify-center'
                                                >
                                                    {challenge.achieved ? (
                                                        <span
                                                            aria-label='Achieved'
                                                            className='text-(--button-primary-bg) text-2xl font-semibold leading-none'
                                                        >
                                                            ✓
                                                        </span>
                                                    ) : (
                                                        <span
                                                            aria-hidden='true'
                                                            className='block h-7 w-7'
                                                        />
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className='type-muted text-sm'>
                                        No active challenges are attached to
                                        this campaign yet.
                                    </p>
                                )}
                            </CardContent>
                        </Card>
                    </div>
                ) : (
                    <Card className='surface-card'>
                        <CardContent className='pt-6'>
                            <div
                                className='space-y-4 lg:hidden'
                                role='list'
                                aria-label='Progress entries'
                            >
                                {progressRows.map((row, index) =>
                                    renderProgressRowEditor(row, index, 'card')
                                )}
                            </div>

                            <div className='mt-4 lg:mt-0 lg:hidden'>
                                <p className='text-xs text-muted-foreground'>
                                    Save changes stays below each entry on
                                    smaller screens so it remains reachable.
                                </p>
                            </div>

                            <div
                                className='mt-6 hidden overflow-x-auto pb-2 lg:block'
                                aria-label='Scrollable progress table'
                            >
                                <table className='min-w-272 w-full border-collapse table-fixed'>
                                    <colgroup>
                                        <col className='w-[44%]' />
                                        <col className='w-28' />
                                        <col className='w-28' />
                                        <col className='w-28' />
                                        <col className='w-[20%]' />
                                        <col className='w-28' />
                                        <col className='w-24' />
                                    </colgroup>
                                    <thead>
                                        <tr className='border-b border-border/70 text-left text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground'>
                                            <th className='px-3 py-2'>
                                                Book name
                                            </th>
                                            <th className='px-3 py-2'>Pages</th>
                                            <th className='px-3 py-2'>
                                                Minutes
                                            </th>
                                            <th className='px-3 py-2 text-center'>
                                                Completed
                                            </th>
                                            <th className='px-3 py-2'>
                                                Challenge
                                            </th>
                                            <th className='px-3 py-2 text-right'>
                                                Points
                                            </th>
                                            <th className='px-3 py-2 text-right'>
                                                <span className='sr-only'>
                                                    Delete
                                                </span>
                                            </th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {progressRows.map((row, index) =>
                                            renderProgressRowEditor(
                                                row,
                                                index,
                                                'table'
                                            )
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            <div className='mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
                                <Button
                                    type='button'
                                    variant='outline'
                                    className='w-full sm:w-auto'
                                    disabled={isProgressReadOnly}
                                    onClick={addProgressRow}
                                >
                                    New Book
                                </Button>

                                <Button
                                    type='button'
                                    className='w-full sm:w-auto'
                                    disabled={
                                        isProgressReadOnly ||
                                        !campaignParticipantId ||
                                        !hasUnsavedChanges ||
                                        isPending
                                    }
                                    onClick={() => persistWorkspace('progress')}
                                >
                                    {isPending &&
                                    pendingSaveTarget === 'progress'
                                        ? 'Saving...'
                                        : 'Save Changes'}
                                </Button>
                            </div>

                            {saveErrorMessage ? (
                                <p className='mt-3 text-sm text-destructive'>
                                    {saveErrorMessage}
                                </p>
                            ) : null}
                        </CardContent>
                    </Card>
                )}
            </div>
        </div>
    )
}

function createEmptyProgressRow(index: number): ProgressRow {
    return {
        bookName: '',
        challengeId: '',
        completed: false,
        id: `progress-row-${index}`,
        minutes: '',
        pages: '',
        rowType: 'STANDARD',
    }
}

function buildWorkspaceState({
    campaignChallenges,
    personalGoalTitle,
    progressRows,
    recommendationTitle,
}: {
    campaignChallenges: LogProgressCampaignChallenge[]
    personalGoalTitle: string
    progressRows: ProgressRow[]
    recommendationTitle: string
}): CampaignWorkspaceState {
    return {
        personalGoalTitle,
        progressRows: sanitizeProgressRows(
            progressRows.filter(
                (row) =>
                    row.rowType === 'PERSONAL_GOAL' ||
                    row.bookName.trim().length > 0
            ),
            campaignChallenges,
            personalGoalTitle
        ),
        recommendationTitle,
    }
}

function getNextProgressRowNumber(rows: ProgressRow[]) {
    const highestIndex = rows.reduce((currentMax, row) => {
        const match = /progress-row-(\d+)$/.exec(row.id)
        const numericIndex = match ? Number(match[1]) : 0

        return numericIndex > currentMax ? numericIndex : currentMax
    }, 0)

    return highestIndex + 1
}

function sanitizeProgressRows(
    rows: ProgressRow[],
    campaignChallenges: LogProgressCampaignChallenge[],
    personalGoalTitle: string
) {
    const usedChallengeIds = new Set<string>()
    const normalizedRows = ensurePersonalGoalRow(
        rows,
        campaignChallenges,
        personalGoalTitle
    )

    return normalizedRows.map((row) => {
        const availableChallenges = getAvailableProgressChallenges({
            campaignChallenges,
            progressRows: normalizedRows,
            rowId: row.id,
        })
        const isAllowedSelection = availableChallenges.some(
            (challenge) => challenge.id === row.challengeId
        )

        if (row.rowType === 'PERSONAL_GOAL') {
            const personalGoalChallenge =
                getPersonalGoalChallenge(campaignChallenges)

            if (personalGoalChallenge?.id) {
                usedChallengeIds.add(personalGoalChallenge.id)
            }

            return {
                ...row,
                bookName: personalGoalTitle,
                challengeId: personalGoalChallenge?.id ?? '',
                rowType: 'PERSONAL_GOAL' as const,
            }
        }

        if (
            !row.challengeId ||
            !isAllowedSelection ||
            usedChallengeIds.has(row.challengeId)
        ) {
            return {
                ...row,
                challengeId: '',
                rowType: 'STANDARD' as const,
            }
        }

        usedChallengeIds.add(row.challengeId)

        return {
            ...row,
            rowType: 'STANDARD' as const,
        }
    })
}

function ensurePersonalGoalRow(
    rows: ProgressRow[],
    campaignChallenges: LogProgressCampaignChallenge[],
    personalGoalTitle: string
) {
    const personalGoalChallenge = getPersonalGoalChallenge(campaignChallenges)
    const existingPersonalGoalRow = rows.find(
        (row) => row.rowType === 'PERSONAL_GOAL'
    )
    const standardRows = rows.filter((row) => row.rowType !== 'PERSONAL_GOAL')
    const personalGoalRow: ProgressRow = {
        bookName: personalGoalTitle,
        challengeId: personalGoalChallenge?.id ?? '',
        completed: existingPersonalGoalRow?.completed ?? false,
        completedAt: existingPersonalGoalRow?.completedAt,
        id: existingPersonalGoalRow?.id ?? 'progress-row-personal-goal',
        minutes: existingPersonalGoalRow?.minutes ?? '',
        pages: existingPersonalGoalRow?.pages ?? '',
        rowType: 'PERSONAL_GOAL',
    }

    return [personalGoalRow, ...standardRows]
}

function getPersonalGoalChallenge(
    campaignChallenges: LogProgressCampaignChallenge[]
) {
    return campaignChallenges.find(
        (challenge) => challenge.kind === 'PERSONAL_GOAL_INSTANCE'
    )
}

export function calculateProgressRowPoints({
    campaignChallenges,
    pointsPerBook,
    pointsPerMinute,
    pointsPerPage,
    row,
}: {
    campaignChallenges: LogProgressCampaignChallenge[]
    pointsPerBook: number
    pointsPerMinute: number
    pointsPerPage: number
    row: ProgressRow
}) {
    return calculateCampaignWorkspaceRowPoints({
        campaignChallenges,
        pointsPerBook,
        pointsPerMinute,
        pointsPerPage,
        row,
    })
}

function formatProgressPoints(value: number) {
    return new Intl.NumberFormat('en-US', {
        maximumFractionDigits: 2,
    }).format(value)
}

function formatChallengeValue(value: number) {
    if (value === 0) {
        return ''
    }

    return Number.isInteger(value)
        ? value.toString()
        : value.toFixed(2).replace(/\.00$/, '').replace(/0$/, '')
}

function serializeWorkspaceState(workspaceState: CampaignWorkspaceState) {
    return JSON.stringify(workspaceState)
}
