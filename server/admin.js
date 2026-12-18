import { invite, normalize, revoke, db } from './store.js'
const [action, address] = process.argv.slice(2)
const email = normalize(address)
if (action === 'invite')
  console.log('Private administrator invitation (48 hours):', invite(email, true))
else if (action === 'reset') {
  const user = db.prepare('SELECT admin FROM users WHERE email=?').get(email)
  if (!user) throw Error('Unknown account')
  revoke(email)
  console.log('Replacement invitation (48 hours):', invite(email, !!user.admin))
} else throw Error('Use npm run admin -- invite EMAIL or reset EMAIL')
