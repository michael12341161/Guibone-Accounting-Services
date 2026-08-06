export const loginAnimStyles = `
@keyframes loginFadeUp {
  0% { opacity: 0; transform: translateY(10px); }
  100% { opacity: 1; transform: translateY(0); }
}

.login-fade-up {
  animation: loginFadeUp 700ms cubic-bezier(.2,.8,.2,1) both;
}

.login-fade-up-2 {
  animation: loginFadeUp 700ms cubic-bezier(.2,.8,.2,1) both;
  animation-delay: 120ms;
}

.login-fade-up-3 {
  animation: loginFadeUp 700ms cubic-bezier(.2,.8,.2,1) both;
  animation-delay: 220ms;
}

@media (prefers-reduced-motion: reduce) {
  .login-fade-up,
  .login-fade-up-2,
  .login-fade-up-3 {
    animation: none !important;
  }
}
`;
