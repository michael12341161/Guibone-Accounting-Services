import React, { useCallback, useMemo, useRef, useState } from "react";
import { ChevronDown, Menu } from "lucide-react";
import {
  DROPDOWN_DIVIDER_CLASS,
  DROPDOWN_ITEM_CLASS,
  DROPDOWN_ITEM_DANGER_CLASS,
  DropdownPanel,
  useHeaderDropdown,
} from "../UI/dropdown";
import { cn } from "../../lib/utils";

export function Navbar({
  logoSrc,
  logoAlt = "Logo",
  title,
  badge,
  userName,
  profileDisplayName,
  profileRole,
  profileMeta,
  avatarSrc,
  onToggleSidebar,
  showSidebarToggle = true,
  showSidebarToggleOnDesktop = false,
  rightContent,
  onLogout,
  profileItems,
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRootRef = useRef(null);
  const profileButtonRef = useRef(null);

  const closeProfile = useCallback(() => setProfileOpen(false), []);
  const profileMenuPosition = useHeaderDropdown({
    open: profileOpen,
    onClose: closeProfile,
    anchorRef: profileButtonRef,
    rootRef: profileRootRef,
  });

  const initials = useMemo(() => {
    return (
      (userName || "")
        .toString()
        .trim()
        .split(/\s+/)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase() || "U"
    );
  }, [userName]);

  const resolvedProfileDisplayName = useMemo(() => {
    return String(profileDisplayName || userName || "User").trim() || "User";
  }, [profileDisplayName, userName]);

  const resolvedProfileRole = String(profileRole || "").trim();
  const resolvedProfileMeta = String(profileMeta || "").trim();

  const effectiveProfileItems = useMemo(() => {
    if (Array.isArray(profileItems) && profileItems.length > 0) return profileItems;

    const defaults = [{ key: "profile", label: "Profile" }];
    if (onLogout) defaults.push({ key: "logout", label: "Logout", tone: "danger", onClick: onLogout });
    return defaults;
  }, [profileItems, onLogout]);

  const onClickProfileItem = (item) => {
    item?.onClick?.();
    setProfileOpen(false);
  };

  return (
    <header className="fixed inset-x-0 top-0 z-30 h-16 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
      <div className="flex h-full w-full items-center justify-between gap-3 px-4 text-base sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          {showSidebarToggle && (
            <button
              type="button"
              className={cn(
                "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors",
                "hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2",
                "dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 dark:focus-visible:ring-offset-slate-950",
                showSidebarToggleOnDesktop ? "" : "lg:hidden"
              )}
              onClick={onToggleSidebar}
              aria-label="Toggle sidebar"
            >
              <Menu className="h-[1.15em] w-[1.15em]" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}

          <div className="flex min-w-0 items-center gap-3">
            {logoSrc && (
              <img
                src={logoSrc}
                alt={logoAlt}
                className="h-9 w-9 shrink-0 rounded-lg object-contain ring-1 ring-slate-200 dark:ring-slate-700"
              />
            )}
            <div className="min-w-0">
              {title && (
                <div className="truncate text-[0.95em] font-semibold leading-tight tracking-[-0.01em] text-slate-900 dark:text-slate-50">
                  {title}
                </div>
              )}
              {badge && (
                <span className="mt-0.5 inline-flex w-fit items-center rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[0.72em] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
                  {badge}
                </span>
              )}
            </div>
          </div>
        </div>

        <div ref={profileRootRef} className="relative flex shrink-0 items-center text-[0.95em]">
          {rightContent && (
            <>
              <div className="flex items-center gap-1.5 text-[1em] sm:gap-2">{rightContent}</div>
              {/* Separates the workspace-wide actions from the account control,
                  so the two groups do not read as one undifferentiated row. */}
              <span
                aria-hidden="true"
                className="mx-2.5 hidden h-6 w-px bg-slate-200 dark:bg-slate-700 sm:block"
              />
            </>
          )}

          <button
            ref={profileButtonRef}
            type="button"
            onClick={() => setProfileOpen((open) => !open)}
            className={cn(
              "ml-1 inline-flex items-center gap-1.5 rounded-full border p-[3px] pr-2 transition-colors sm:ml-0",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950",
              profileOpen
                ? "border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-slate-800"
                : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
            )}
            aria-haspopup="menu"
            aria-expanded={profileOpen}
            aria-label="Open profile menu"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-indigo-600">
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={resolvedProfileDisplayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-[0.8em] font-semibold text-white">{initials}</span>
              )}
            </span>
            <ChevronDown
              className={cn(
                "h-4 w-4 text-slate-500 transition-transform duration-200 dark:text-slate-400",
                profileOpen ? "rotate-180" : ""
              )}
              strokeWidth={2}
              aria-hidden="true"
            />
          </button>

          {profileOpen && (
            <DropdownPanel
              position={profileMenuPosition}
              width="17rem"
              role="menu"
              aria-label="Profile menu"
            >
              <div className="flex items-center gap-3 px-4 py-3.5">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-indigo-600 ring-1 ring-slate-900/5 dark:ring-white/10">
                  {avatarSrc ? (
                    <img
                      src={avatarSrc}
                      alt={resolvedProfileDisplayName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-sm font-semibold text-white">{initials}</span>
                  )}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold leading-tight text-slate-900 dark:text-slate-50">
                    {resolvedProfileDisplayName}
                  </div>
                  {resolvedProfileRole ? (
                    <div className="mt-0.5 truncate text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      {resolvedProfileRole}
                    </div>
                  ) : null}
                  {resolvedProfileMeta ? (
                    <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {resolvedProfileMeta}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className={DROPDOWN_DIVIDER_CLASS} />

              <div className="py-1.5">
                {effectiveProfileItems.map((item) => {
                  const isDanger = (item?.tone || "default") === "danger";
                  return (
                    <React.Fragment key={item?.key || item?.label}>
                      {item?.separatorBefore ? (
                        <div className={cn("my-1.5", DROPDOWN_DIVIDER_CLASS)} />
                      ) : null}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => onClickProfileItem(item)}
                        className={isDanger ? DROPDOWN_ITEM_DANGER_CLASS : DROPDOWN_ITEM_CLASS}
                        aria-label={item?.label}
                      >
                        {item?.icon ? (
                          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-current opacity-80">
                            {item.icon}
                          </span>
                        ) : null}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{item?.label}</span>
                          {/* Sits under the label rather than beside it: the
                              expiry wording is nearly as wide as the item name,
                              and an inline pill truncated both. */}
                          {item?.badgeLabel ? (
                            <span className="mt-0.5 block truncate text-xs font-medium text-rose-600 dark:text-rose-400">
                              {item.badgeLabel}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            </DropdownPanel>
          )}
        </div>
      </div>
    </header>
  );
}
