import React from "react";
import { Link } from "react-router-dom";
import { appLogo } from "../../assets/branding";

const quickLinks = [
  { label: "Home", href: "#home" },
  { label: "About", href: "#about" },
  { label: "Contact Us", href: "#contact" },
];

const authLinks = [
  { label: "Sign In", to: "/login" },
  { label: "Sign Up", to: "/sign-up" },
];

const services = ["Auditing", "Tax Filing", "Bookkeeping", "Consultation"];

const contactInfo = [
  {
    label: "Email",
    value: "nacaya.michael123@gmail.com",
    href: "mailto:nacaya.michael123@gmail.com",
  },
  {
    label: "Phone",
    value: "+63 935 478 6152",
    href: "tel:+639354786152",
  },
  {
    label: "Address",
    value: "Tiano Brothers Street, Barangay 8, Poblacion, Cagayan de Oro, Northern Mindanao, 9000, Philippines",
  },
];

function FooterSection({ title, children }) {
  return (
    <section className="space-y-4">
      <h2 className="text-[0.68rem] font-semibold uppercase text-emerald-700 dark:text-emerald-300">{title}</h2>
      {children}
    </section>
  );
}

export default function Footer({ onOpenSignUp }) {
  return (
    <footer className="w-full border-t border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 border-b border-slate-200 pb-8 sm:grid-cols-2 xl:grid-cols-[1.35fr_1fr_1fr_1.15fr] dark:border-slate-800">
          <FooterSection title="System Information">
            <div className="space-y-4">
              <img
                src={appLogo}
                alt="Monitoring System"
                className="h-11 w-11 rounded-lg border border-slate-200 bg-white object-contain p-1 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              />
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-950 dark:text-white">Guibone Accounting Services</h3>
                <p className="max-w-sm text-xs leading-5 text-slate-600 dark:text-slate-300">
                  A system that helps manage clients, appointments, and accounting services.
                </p>
              </div>
            </div>
          </FooterSection>

          <FooterSection title="Quick Links">
            <nav aria-label="Footer quick links">
              <ul className="space-y-3">
                {quickLinks.map((item) => (
                  <li key={item.label}>
                    <a
                      href={item.href}
                      className="text-xs font-medium text-slate-600 transition-colors duration-200 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
                {authLinks.map((item) => (
                  <li key={item.label}>
                    {item.label === "Sign Up" && typeof onOpenSignUp === "function" ? (
                      <button
                        type="button"
                        onClick={onOpenSignUp}
                        className="bg-transparent p-0 text-left text-xs font-medium text-slate-600 transition-colors duration-200 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300"
                        aria-haspopup="dialog"
                      >
                        {item.label}
                      </button>
                    ) : (
                      <Link
                        to={item.to}
                        className="text-xs font-medium text-slate-600 transition-colors duration-200 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300"
                      >
                        {item.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          </FooterSection>

          <FooterSection title="Services">
            <ul className="space-y-3">
              {services.map((service) => (
                <li key={service} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                  <span>{service}</span>
                </li>
              ))}
            </ul>
          </FooterSection>

          <FooterSection title="Contact Info">
            <ul className="space-y-4">
              {contactInfo.map((item) => (
                <li key={item.label} className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-950 dark:text-white">{item.label}</p>
                  {item.href ? (
                    <a
                      href={item.href}
                      className="text-xs leading-5 text-slate-600 transition-colors duration-200 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300"
                    >
                      {item.value}
                    </a>
                  ) : (
                    <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">{item.value}</p>
                  )}
                </li>
              ))}
            </ul>
          </FooterSection>
        </div>

        <p className="pt-5 text-center text-xs text-slate-500 dark:text-slate-400">
          &copy; 2026 Guibone Accounting Services | All Rights Reserved
        </p>
      </div>
    </footer>
  );
}
