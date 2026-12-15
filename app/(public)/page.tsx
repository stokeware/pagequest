import Link from 'next/link'
import { getServerSession } from 'next-auth/next'
import { redirect } from 'next/navigation'

import { SkipLink } from '@/components/ui'
import { authOptions } from '@/lib/auth'
import { getSignedInLandingPath } from '@/lib/auth/access'

export default async function HomePage() {
    const session = await getServerSession(authOptions)
    const isAuthenticated = Boolean(session?.user)
    const redirectPath = isAuthenticated
        ? getSignedInLandingPath({
              grantedRoles: Array.isArray(session?.user?.roles)
                  ? session.user.roles
                  : [],
              isAuthenticated,
          })
        : null

    if (redirectPath) {
        redirect(redirectPath)
    }

    return (
        <>
            <SkipLink targetId='main-content'>Skip to main content</SkipLink>
            <main
                id='main-content'
                tabIndex={-1}
                className='relative isolate flex min-h-screen items-end justify-center overflow-hidden px-4 pt-10 pb-[22vh] sm:px-8 lg:px-12'
            >
                <h1 className='sr-only'>Page Quest</h1>
                <Link
                    href='/sign-in'
                    className={[
                        'border-b-2 border-[#daa518] pb-1 text-center text-[1.25rem] leading-tight font-bold tracking-[0.08em]',
                        'text-balance text-[#dfc68c]! transition-[color,border-color] duration-200 sm:text-[1.75rem] lg:text-[2.25rem]',
                        'hover:border-[#f0f0f0] hover:text-[#f0f0f0]! focus-visible:outline-2 focus-visible:outline-offset-8',
                        'focus-visible:outline-[#daa518]',
                    ].join(' ')}
                    style={{
                        fontFamily:
                            "var(--font-cinzel), 'Trajan Pro', 'Palatino Linotype', serif",
                        textShadow:
                            '0 2px 4px rgba(12, 8, 4, 0.95), 0 0 18px rgba(12, 8, 4, 0.9), 0 0 42px rgba(12, 8, 4, 0.75)',
                    }}
                >
                    Join the Winter Quest
                </Link>
            </main>
        </>
    )
}
