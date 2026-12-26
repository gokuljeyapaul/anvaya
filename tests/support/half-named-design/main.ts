import '../unnamed-design/main'

const STEPS: Partial<Record<string, string>> = {
  'Sign up': 'sign-up.open',
  'Create account': 'sign-up.go',
  'Your name': 'sign-up.name',
  Email: 'sign-up.email',
  Password: 'sign-up.password',
}
function nameThem(): void {
  if (location.pathname === '/join') return
  for (const one of document.querySelectorAll<HTMLElement>('button, label')) {
    const step = STEPS[one.textContent]
    const named = one.querySelector('input') ?? one
    if (step && named.dataset.step !== step) named.dataset.step = step
  }
}
new MutationObserver(nameThem).observe(document.body, { childList: true, subtree: true })
nameThem()
