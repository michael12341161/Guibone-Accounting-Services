import React from "react";
import { Pagination } from "../components/UI/pagination";
import { usePagination } from "../hooks/usePagination";
import { formatDateTime } from "../utils/helpers";

const BLOCKED_ACCOUNTS_PAGE_SIZE = 10;

const SECURITY_FIELDS = [
  {
    key: "maxPasswordLength",
    label: "Maximum Password Length",
    helper: "Default 64. Allowed range: 6 to 256 characters.",
    min: 6,
    max: 256,
  },
  {
    key: "passwordExpiryDays",
    label: "Password Expiry (days)",
    helper: "Default 90. Set to 0 to disable password expiry entirely.",
    min: 0,
    max: 3650,
  },
  {
    key: "sessionTimeoutMinutes",
    label: "Session Timeout (minutes)",
    helper: "Default 30. Users are signed out automatically after inactivity.",
    min: 1,
    max: 1440,
  },
  {
    key: "lockoutAttempts",
    label: "Lockout After Failed Attempts",
    helper:
      "Default 5. This many failed credential checks are allowed - the next one blocks the account. At 5, the 6th failed attempt blocks it. Also caps how many wrong password reset codes a visitor may enter before the code is discarded.",
    min: 1,
    max: 100,
  },
  {
    key: "lockoutDurationMinutes",
    label: "Lockout Duration (minutes)",
    helper:
      "Default 15. Locked accounts unlock automatically after this duration, and it is also the wait before a new password reset code can be requested.",
    min: 1,
    max: 10080,
  },
  {
    key: "lockoutBlockThreshold",
    label: "Block Account After Lockout Durations",
    helper:
      "Default 2. This many lockout durations are allowed - the next one blocks the account instead of expiring. At 2, the account may sit out two 15-minute lockouts and the 3rd blocks it. A blocked account never unblocks on its own; only an administrator can restore access. Set to 0 to keep every lockout temporary.",
    min: 0,
    max: 100,
  },
];

export default function SecuritySettingsSection({
  securityLoading,
  security,
  securityErrors,
  updateSecurity,
  updateLoginVerificationToggle,
  handleSaveSecurity,
  securitySaving,
  lockedAccounts = [],
  lockedAccountsLoading = false,
  unlockingUserId = null,
  handleUnlockAccount,
  refreshLockedAccounts,
}) {
  const lockoutLimit = Number(security?.lockoutAttempts) || 0;
  const blockThreshold = Number(security?.lockoutBlockThreshold) || 0;
  // resetKey on the row count so unblocking the last row of the final page
  // returns to page 1 instead of leaving an empty table behind.
  const blockedPagination = usePagination(lockedAccounts, {
    pageSize: BLOCKED_ACCOUNTS_PAGE_SIZE,
    resetKey: String(lockedAccounts.length),
  });

  return (
    <>
    <div className="flex w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 py-4">
        <h3 className="text-base font-semibold text-slate-800">Security Settings</h3>
        <p className="mt-1 text-sm text-slate-500">
          Save the password, expiry, timeout, account lockout, and login verification rules used by the system.
        </p>
      </div>

      <div className="space-y-5 p-5">
        {securityLoading ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
            Loading security settings...
          </div>
        ) : (
          <div className="space-y-4">
            {SECURITY_FIELDS.map((field) => (
              <div
                key={field.key}
                className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4 md:grid-cols-[minmax(0,1fr)_220px] md:items-start"
              >
                <div>
                  <label className="block text-sm font-semibold text-slate-800">{field.label}</label>
                  <p className="mt-1 text-xs leading-5 text-slate-500">{field.helper}</p>
                </div>

                <div>
                  <input
                    type="number"
                    min={field.min}
                    max={field.max}
                    step={1}
                    value={security[field.key]}
                    onChange={updateSecurity(field.key)}
                    className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:ring-4 ${securityErrors[field.key]
                      ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/15"
                      : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-500/15"
                      }`}
                  />
                  {securityErrors[field.key] ? (
                    <p className="mt-1 text-xs text-rose-600">{securityErrors[field.key]}</p>
                  ) : null}
                </div>
              </div>
            ))}

            <label className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-4">
              <div>
                <div className="text-sm font-semibold text-slate-800">Disable Login Verification</div>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Turns off the math verification challenge on the public login page. Leave unchecked to keep
                  verification required.
                </p>
              </div>
              <input
                type="checkbox"
                checked={!security.loginVerificationEnabled}
                onChange={updateLoginVerificationToggle}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500/30"
              />
            </label>
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/60 px-5 py-4">
        <button
          type="button"
          onClick={handleSaveSecurity}
          disabled={securityLoading || securitySaving}
          className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {securitySaving ? "Saving..." : "Save Settings"}
        </button>
      </div>
    </div>

    <div className="mt-5 flex w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h3 className="text-base font-semibold text-slate-800">Blocked Accounts</h3>
          <p className="mt-1 text-sm text-slate-500">
            {lockoutLimit > 0
              ? `Accounts blocked after more than ${lockoutLimit} failed login attempt${lockoutLimit === 1 ? "" : "s"}. They unblock on their own after the lockout duration, or immediately when you unblock them here.`
              : "Accounts blocked by the failed login attempt rule."}
            {blockThreshold > 0
              ? ` Going past ${blockThreshold} lockout duration${blockThreshold === 1 ? "" : "s"} blocks the account permanently - those rows stay here until you unblock them.`
              : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={refreshLockedAccounts}
          disabled={lockedAccountsLoading}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {lockedAccountsLoading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      <div className="p-5">
        {lockedAccountsLoading && lockedAccounts.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
            Loading blocked accounts...
          </div>
        ) : lockedAccounts.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
            No accounts are blocked right now.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="w-12 px-3 py-2 font-semibold">#</th>
                  <th className="px-3 py-2 font-semibold">Account</th>
                  <th className="px-3 py-2 font-semibold">Role</th>
                  <th className="px-3 py-2 font-semibold">Failed Attempts</th>
                  <th className="px-3 py-2 font-semibold">Lockout Durations</th>
                  <th className="px-3 py-2 font-semibold">Blocked Until</th>
                  <th className="px-3 py-2 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {blockedPagination.pageItems.map((account, index) => {
                  const isUnlocking = Number(unlockingUserId) === Number(account?.id);

                  return (
                    <tr key={account.id} className="border-b border-slate-100 last:border-0">
                      {/* Numbered across the whole list, not restarting per page. */}
                      <td className="px-3 py-3 text-slate-500">
                        {blockedPagination.rangeStart + index}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-800">
                          {account?.full_name || account?.username || "-"}
                        </div>
                        <div className="text-xs text-slate-500">{account?.email || "-"}</div>
                      </td>
                      <td className="px-3 py-3 text-slate-700">{account?.role_name || "-"}</td>
                      <td className="px-3 py-3 text-slate-700">{account?.failed_attempts ?? 0}</td>
                      <td className="px-3 py-3 text-slate-700">
                        {account?.lockout_count ?? 0}
                        {blockThreshold > 0 ? (
                          <span className="text-slate-400"> / {blockThreshold}</span>
                        ) : null}
                      </td>
                      {/* A permanent block has no expiry to count down to, so it
                          is named instead of being shown as a blank date. */}
                      <td className="px-3 py-3 text-slate-700">
                        {account?.is_blocked ? (
                          <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                            Until unblocked
                          </span>
                        ) : account?.locked_until ? (
                          formatDateTime(account.locked_until)
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleUnlockAccount?.(account)}
                          disabled={isUnlocking}
                          className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                          {isUnlocking ? "Unblocking..." : "Unblock"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <Pagination
              page={blockedPagination.page}
              totalPages={blockedPagination.totalPages}
              total={blockedPagination.total}
              rangeStart={blockedPagination.rangeStart}
              rangeEnd={blockedPagination.rangeEnd}
              canPrev={blockedPagination.canPrev}
              canNext={blockedPagination.canNext}
              onPrev={blockedPagination.goToPrev}
              onNext={blockedPagination.goToNext}
              itemLabel="blocked accounts"
              disabled={lockedAccountsLoading}
            />
          </div>
        )}
      </div>
    </div>
    </>
  );
}
