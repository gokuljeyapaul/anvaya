import { can } from './access/can'
import { createApp } from './http/create-app'

/** Until sign-in is built, everyone is a stranger. */
export default createApp(
  {},
  {
    webOrigin: 'http://localhost:5173',
    identify: () => Promise.resolve({ kind: 'stranger' }),
    can,
    report: () => {
      // Error reporting arrives with the first deployment.
    },
  },
)
