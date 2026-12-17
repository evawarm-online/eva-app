export default function LegalLinks({ centered = false }: { centered?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: centered ? 'center' : 'flex-end',
        gap: 10,
        fontSize: 11.5,
        color: 'var(--text-muted)',
      }}
    >
      <a
        href="https://evawarm.online/privacy"
        target="_blank"
        rel="noopener noreferrer"
        style={{ color: 'var(--text-muted)', textDecoration: 'underline' }}
      >
        Privacy Policy
      </a>
      <span aria-hidden="true">·</span>
      <a
        href="https://evawarm.online/terms"
        target="_blank"
        rel="noopener noreferrer"
        style={{ color: 'var(--text-muted)', textDecoration: 'underline' }}
      >
        Terms of Service
      </a>
    </div>
  )
}
