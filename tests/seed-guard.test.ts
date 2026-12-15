import { describe, expect, it } from 'vitest'

import { assertLocalSeedTarget } from '@/prisma/seed-guard.mjs'

const localUrl =
    'postgresql://pagequest:pagequest@127.0.0.1:5433/pagequest?schema=public'
const hostedUrl =
    'postgresql://user:secret@ep-quiet-sun-123.us-east-2.aws.neon.tech/pagequest?sslmode=require'

describe('seed guard', () => {
    it('allows local databases', () => {
        expect(() => assertLocalSeedTarget(localUrl, {})).not.toThrow()
        expect(() =>
            assertLocalSeedTarget(
                'postgresql://pagequest@localhost/pagequest',
                {}
            )
        ).not.toThrow()
        expect(() =>
            assertLocalSeedTarget(
                'postgresql://pagequest@[::1]:5433/pagequest',
                {}
            )
        ).not.toThrow()
    })

    it('refuses hosted databases without naming credentials', () => {
        expect(() => assertLocalSeedTarget(hostedUrl, {})).toThrowError(
            /Refusing to seed ep-quiet-sun-123\.us-east-2\.aws\.neon\.tech/
        )
        expect(() => assertLocalSeedTarget(hostedUrl, {})).not.toThrowError(
            /secret/
        )
    })

    it('refuses connection strings it cannot parse', () => {
        expect(() => assertLocalSeedTarget('not a url', {})).toThrowError(
            /an unrecognized database/
        )
    })

    it('allows a hosted database only with the explicit override', () => {
        expect(() =>
            assertLocalSeedTarget(hostedUrl, {
                PAGEQUEST_ALLOW_REMOTE_SEED: '1',
            })
        ).not.toThrow()
        expect(() =>
            assertLocalSeedTarget(hostedUrl, {
                PAGEQUEST_ALLOW_REMOTE_SEED: 'true',
            })
        ).toThrow()
    })
})
