/** Shown instead of personal data until an account is detected from the League client (there is no demo player and no typing). */
export function NeedRiotId({ what = "your games" }: { what?: string }) {
  return (
    <div className="glass rounded-lg p-6 text-sm max-w-xl" role="status">
      <div className="font-medium mb-1">No account detected, so no {what} yet.</div>
      <div className="text-muted">Open the League client and sign in: Apex finds your account by itself. You can still search any Riot ID above.</div>
    </div>);
}
