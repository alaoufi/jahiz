import { appleEnabled } from '@/lib/apple-wallet'
import { googleEnabled } from '@/lib/env'
import { vapidKeys } from '@/lib/keys'
import { providerPhone } from '@/lib/provider'
import MyCode from './code'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'رمزي في رِنّ' }
export default async function MePage() {
  return <MyCode appleWallet={appleEnabled()} google={googleEnabled()} vapid={vapidKeys().publicKey} phone={await providerPhone()} />
}
