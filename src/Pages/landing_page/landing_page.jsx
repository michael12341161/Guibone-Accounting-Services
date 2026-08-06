import React, { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Clock3,
  FileText,
  LoaderCircle,
  LockKeyhole,
  Mail,
  MapPin,
  Menu,
  Phone,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import { appLogo } from "../../assets/branding";
import DarkModeToggle from "../../components/darkmode/DarkModeToggle";
import SignUpModal from "../../components/auth/SignUpModal";
import Footer from "../../components/footer/footer";
import { RouteLoadingPanel } from "../../components/layout/route_loading_panel";
import { getHomePathForRole } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../hooks/useAuth";
import { api } from "../../services/api";
import {
  loginBackgroundImage,
  preloadLoginBackgroundImage,
} from "../../utils/login_background_preload";
import { showErrorToast, showSuccessToast } from "../../utils/feedback";
import { DEFAULT_MAP_ZOOM, geocodeBusinessAddress } from "../../utils/business_location";
import { getUserRole } from "../../utils/helpers";

const sectionLinks = [
  { label: "Home", href: "#home" },
  { label: "Services", href: "#services" },
  { label: "About", href: "#about" },
  { label: "Office", href: "#office-location" },
  { label: "Contact", href: "#contact" },
];

const getSectionIdFromHref = (href) => href.replace("#", "");
const sectionIds = sectionLinks.map((item) => getSectionIdFromHref(item.href));

// Fixed header is 3.5rem tall; the scroll spy needs a little slack below it.
const SCROLL_SPY_OFFSET = 96;

const OFFICE_NAME = "Guibone Accounting Services";
const OFFICE_ADDRESS = "Tiano Brothers Street, Barangay 8, Poblacion, Cagayan de Oro, Northern Mindanao, 9000, Philippines";
const OFFICE_ADDRESS_DESCRIPTION = "Visit the office for in-person consultations, document submission, and client assistance.";
const OFFICE_HOURS = "Mon-Fri, 8:00 AM - 5:00 PM";
const OFFICE_MAP_QUERIES = [
  OFFICE_ADDRESS,
  "Tiano Brothers Street, Barangay 8, Cagayan de Oro, 9000, Philippines",
  "Barangay 8, Poblacion, Cagayan de Oro, 9000, Philippines",
];
const OFFICE_MAP_SEARCH_URL = `https://www.openstreetmap.org/search?query=${encodeURIComponent(OFFICE_ADDRESS)}`;

const LANDING_MARKER_ICON = L.icon({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

const serviceItems = [
  {
    title: "DTI / SEC Registration",
    description: "Guide new businesses through complete registration steps, submissions, and approval tracking.",
    icon: Building2,
  },
  {
    title: "BIR Registration",
    description: "Monitor BIR compliance requirements, deadlines, and filing milestones with clear status updates.",
    icon: FileText,
  },
  {
    title: "SSS, PhilHealth & Pag-IBIG",
    description: "Track agency registrations, supporting requirements, and filing progress for employer compliance.",
    icon: Users,
  },
  {
    title: "Tax Consultation",
    description: "Track consultations, notes, and next actions for smarter tax planning and compliance.",
    icon: ClipboardList,
  },
  {
    title: "Audit Services",
    description: "Organize audit requests, working papers, and progress monitoring across stakeholders.",
    icon: CheckCircle2,
  },
  {
    title: "Client Record Management",
    description: "Keep client profiles, business data, documents, and requests secured and easy to retrieve.",
    icon: LockKeyhole,
  },
];

const heroHighlights = [
  { title: "Client records", description: "Profiles, requirements, and business details in one place.", icon: Users },
  { title: "Task monitoring", description: "Processing stages with owners and status per request.", icon: ClipboardList },
  { title: "Document tracking", description: "Submitted files and follow-ups kept together.", icon: FileText },
  { title: "Scheduling", description: "Appointments and reminders before filing deadlines.", icon: CalendarCheck },
];

const heroFacts = [
  { label: "Workflow", value: "Role-based" },
  { label: "Tracking", value: "Real-time" },
  { label: "Access", value: "Secure" },
];

const aboutHighlights = [
  {
    title: "Role-based workflows",
    description: "Admins, accountants, secretaries, and clients see only what they need.",
    icon: ShieldCheck,
  },
  {
    title: "Clear progress monitoring",
    description: "Track tasks, requirements, and service steps from intake to completion in one timeline.",
    icon: ClipboardList,
  },
  {
    title: "Scheduling and follow-ups",
    description: "Coordinate appointments and reminders so no filing deadline is missed.",
    icon: CalendarCheck,
  },
];

const aboutStats = [
  { label: "Clients", value: "Organized" },
  { label: "Tasks", value: "Trackable" },
  { label: "Appointments", value: "Scheduled" },
];

const contactItems = [
  {
    label: "Email",
    value: "nacaya.michael123@gmail.com",
    href: "mailto:nacaya.michael123@gmail.com",
    description: "For account access, onboarding support, and general client concerns.",
    icon: Mail,
  },
  {
    label: "Phone",
    value: "+63 935 478 6152",
    href: "tel:+639354786152",
    description: "Reach the office for appointment coordination and follow-up questions.",
    icon: Phone,
  },
  {
    label: "Address",
    value: OFFICE_ADDRESS,
    description: "Visit for in-person consultations, document submission, and assistance.",
    icon: MapPin,
  },
];

const workflowSteps = [
  { step: "01", title: "Submit", desc: "Upload requirements and provide client details." },
  { step: "02", title: "Track", desc: "See real-time updates across tasks and appointments." },
  { step: "03", title: "Complete", desc: "Get notified once the service is finished." },
];

const initialContactForm = {
  name: "",
  email: "",
  message: "",
};

function cx(...classes) {
  return classes.filter(Boolean).join(" ");
}

// Landing surface tokens.
//
// Dark values are literal hex instead of the slate-900/950 utilities on purpose:
// the global `html.dark` rules in assets/styles/index.css collapse both of those
// utilities onto the same colour, which flattens every card into the page
// background. Solid colours only here - no gradients.
function getTheme(isDarkMode) {
  return {
    isDarkMode,
    page: isDarkMode ? "bg-[#020617]" : "bg-slate-50",
    sectionBase: isDarkMode ? "bg-[#020617]" : "bg-slate-50",
    sectionAlt: isDarkMode ? "bg-[#070d1a]" : "bg-white",
    header: isDarkMode ? "bg-[#040a15]" : "bg-white",
    surface: isDarkMode ? "bg-[#0e1626]" : "bg-white",
    surfaceMuted: isDarkMode ? "bg-[#151f33]" : "bg-slate-50",
    border: isDarkMode ? "border-[#1e2a3f]" : "border-slate-200",
    borderStrong: isDarkMode ? "border-[#2c3c57]" : "border-slate-300",
    borderHover: isDarkMode ? "hover:border-[#3f7d68]" : "hover:border-emerald-300",
    divider: isDarkMode ? "bg-[#1e2a3f]" : "bg-slate-200",
    heading: isDarkMode ? "text-slate-50" : "text-slate-900",
    body: isDarkMode ? "text-slate-300" : "text-slate-600",
    muted: isDarkMode ? "text-slate-400" : "text-slate-500",
    accent: isDarkMode ? "text-emerald-300" : "text-emerald-700",
    accentSoft: isDarkMode ? "bg-[#10251f] text-emerald-300" : "bg-emerald-50 text-emerald-700",
    dot: isDarkMode ? "bg-emerald-400" : "bg-emerald-600",
  };
}

const BUTTON_SIZES = {
  sm: "h-8 rounded-md px-3 text-xs",
  md: "h-9 rounded-md px-4 text-[13px]",
  lg: "h-10 rounded-md px-5 text-[13px]",
};

// Every clickable action on the page routes through this so heights, radii and
// colour pairs stay identical whether the element is a button, a Link or an <a>.
function buttonClass({ variant = "primary", size = "md", isDarkMode, block = false, className }) {
  const variants = {
    primary: isDarkMode
      ? "bg-emerald-500 text-[#04160e] shadow-sm hover:bg-emerald-400 active:bg-emerald-500"
      : "bg-emerald-700 text-white shadow-sm hover:bg-emerald-800 active:bg-emerald-900",
    secondary: isDarkMode
      ? "border border-[#2c3c57] bg-[#111c2e] text-slate-100 hover:border-emerald-500 hover:bg-[#16233a] hover:text-emerald-300"
      : "border border-slate-300 bg-white text-slate-700 shadow-sm hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-800",
    ghost: isDarkMode
      ? "text-slate-300 hover:bg-[#111c2e] hover:text-white"
      : "text-slate-600 hover:bg-slate-200 hover:text-slate-900",
  };

  return cx(
    "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold transition-colors duration-200",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
    "disabled:cursor-not-allowed disabled:opacity-60",
    BUTTON_SIZES[size],
    variants[variant],
    block && "w-full",
    className
  );
}

function Button({ variant, size, isDarkMode, block, className, children, ...rest }) {
  return (
    <button className={buttonClass({ variant, size, isDarkMode, block, className })} {...rest}>
      {children}
    </button>
  );
}

function Container({ className, children }) {
  return <div className={cx("mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8", className)}>{children}</div>;
}

function Section({ id, tone = "base", theme, divider = true, className, children }) {
  return (
    <section
      id={id}
      className={cx(
        "scroll-mt-[4.5rem]",
        divider && "border-b",
        tone === "alt" ? theme.sectionAlt : theme.sectionBase,
        theme.border,
        className
      )}
    >
      <Container className="py-10 sm:py-12 lg:py-14">{children}</Container>
    </section>
  );
}

function Eyebrow({ children, theme, className }) {
  return (
    <p className={cx("text-[11px] font-semibold uppercase tracking-[0.14em]", theme.accent, className)}>{children}</p>
  );
}

function NavLink({ href, children, active, onClick, theme }) {
  return (
    <a
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cx(
        "inline-flex h-8 items-center justify-center rounded-md px-3 text-[13px] font-medium transition-colors duration-200",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
        active
          ? theme.isDarkMode
            ? "bg-[#16233a] text-emerald-300"
            : "bg-white text-emerald-800 shadow-sm"
          : theme.isDarkMode
            ? "text-slate-400 hover:text-slate-100"
            : "text-slate-600 hover:text-slate-900"
      )}
    >
      {children}
    </a>
  );
}

function SectionHeading({ eyebrow, title, description, align = "left", theme }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4 }}
      className={cx("max-w-2xl", align === "center" && "mx-auto text-center")}
    >
      <Eyebrow theme={theme}>{eyebrow}</Eyebrow>
      <h2 className={cx("mt-2 text-lg font-semibold tracking-tight sm:text-xl", theme.heading)}>{title}</h2>
      {description ? (
        <p className={cx("mt-2 text-[13px] leading-6", theme.body)}>{description}</p>
      ) : null}
    </motion.div>
  );
}

function IconBadge({ icon: Icon, theme, className }) {
  return (
    <span
      className={cx(
        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md",
        theme.accentSoft,
        className
      )}
    >
      <Icon className="h-4 w-4" strokeWidth={1.9} />
    </span>
  );
}

function StatCard({ label, value, theme }) {
  return (
    <div className={cx("rounded-lg border px-4 py-3", theme.surface, theme.border)}>
      <p className={cx("text-[11px] font-medium uppercase tracking-wide", theme.muted)}>{label}</p>
      <p className={cx("mt-1 text-sm font-semibold", theme.heading)}>{value}</p>
    </div>
  );
}

function ServiceCard({ title, description, icon, theme }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.35 }}
      className={cx(
        "flex h-full gap-3 rounded-lg border p-4 transition-colors duration-200",
        theme.surface,
        theme.border,
        theme.borderHover
      )}
    >
      <IconBadge icon={icon} theme={theme} />
      <div className="min-w-0">
        <h3 className={cx("text-sm font-semibold", theme.heading)}>{title}</h3>
        <p className={cx("mt-1.5 text-[13px] leading-6", theme.body)}>{description}</p>
      </div>
    </motion.article>
  );
}

function ContactInput({ label, name, value, onChange, type = "text", placeholder, multiline = false, theme }) {
  // `!bg` / `!border` are required: index.css styles `html.dark input` at element
  // specificity, which otherwise wins over these utilities.
  const fieldClass = cx(
    "w-full rounded-md border px-3 py-2.5 text-[13px] outline-none transition-colors duration-200",
    "focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/40",
    theme.isDarkMode
      ? "!border-[#2c3c57] !bg-[#0a1120] !text-slate-100 placeholder:!text-slate-500"
      : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400"
  );

  return (
    <label className="block">
      <span className={cx("mb-1.5 block text-xs font-semibold", theme.isDarkMode ? "text-slate-200" : "text-slate-700")}>
        {label}
      </span>
      {multiline ? (
        <textarea
          name={name}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          rows={4}
          className={cx(fieldClass, "min-h-[112px] resize-y")}
          required
        />
      ) : (
        <input
          type={type}
          name={name}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className={fieldClass}
          required
        />
      )}
    </label>
  );
}

function ContactInfoItem({ label, value, description, href, icon, theme }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.35 }}
      className={cx(
        "flex h-full gap-3 rounded-lg border p-4 transition-colors duration-200",
        theme.surface,
        theme.border,
        theme.borderHover
      )}
    >
      <IconBadge icon={icon} theme={theme} />
      <div className="min-w-0">
        <p className={cx("text-[11px] font-semibold uppercase tracking-wide", theme.muted)}>{label}</p>
        {href ? (
          <a
            href={href}
            className={cx(
              "mt-1 block break-words text-[13px] font-semibold transition-colors duration-200",
              theme.isDarkMode ? "text-slate-50 hover:text-emerald-300" : "text-slate-900 hover:text-emerald-700"
            )}
          >
            {value}
          </a>
        ) : (
          <p className={cx("mt-1 break-words text-[13px] font-semibold", theme.heading)}>{value}</p>
        )}
        <p className={cx("mt-1.5 text-[13px] leading-6", theme.body)}>{description}</p>
      </div>
    </motion.article>
  );
}

function LandingMapSizeController({ watchKey }) {
  const map = useMap();

  useEffect(() => {
    const firstFrame = window.requestAnimationFrame(() => {
      map.invalidateSize(false);
    });
    const secondPass = window.setTimeout(() => {
      map.invalidateSize(false);
    }, 180);

    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.clearTimeout(secondPass);
    };
  }, [map, watchKey]);

  useEffect(() => {
    const handleResize = () => {
      map.invalidateSize(false);
    };

    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, [map]);

  return null;
}

function OfficeMapCard({ theme }) {
  const [mapLocation, setMapLocation] = useState(null);
  const [mapLoading, setMapLoading] = useState(true);
  const [mapError, setMapError] = useState("");

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    setMapLoading(true);
    setMapError("");

    geocodeBusinessAddress(OFFICE_MAP_QUERIES, { signal: controller.signal })
      .then((nextLocation) => {
        if (!active) {
          return;
        }

        setMapLocation(nextLocation);
      })
      .catch((error) => {
        if (!active || controller.signal.aborted) {
          return;
        }

        setMapLocation(null);
        setMapError(error?.message || "Unable to load the office map right now.");
      })
      .finally(() => {
        if (!active) {
          return;
        }

        setMapLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const openStreetMapHref = mapLocation
    ? `https://www.openstreetmap.org/?mlat=${mapLocation.lat}&mlon=${mapLocation.lng}#map=${DEFAULT_MAP_ZOOM}/${mapLocation.lat}/${mapLocation.lng}`
    : OFFICE_MAP_SEARCH_URL;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4 }}
      className={cx("rounded-xl border p-4 sm:p-5", theme.surface, theme.border)}
    >
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4">
          <img
            src={loginBackgroundImage}
            alt="Guibone Accounting Services office"
            className={cx("w-full rounded-lg border object-cover", theme.border)}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <div className={cx("rounded-lg border p-3", theme.surfaceMuted, theme.border)}>
              <div className="flex items-center gap-2">
                <Clock3 className={cx("h-3.5 w-3.5", theme.accent)} strokeWidth={2} />
                <p className={cx("text-[11px] font-semibold uppercase tracking-wide", theme.muted)}>Office hours</p>
              </div>
              <p className={cx("mt-1.5 text-[13px] font-semibold", theme.heading)}>{OFFICE_HOURS}</p>
            </div>
            <div className={cx("rounded-lg border p-3", theme.surfaceMuted, theme.border)}>
              <div className="flex items-center gap-2">
                <ShieldCheck className={cx("h-3.5 w-3.5", theme.accent)} strokeWidth={2} />
                <p className={cx("text-[11px] font-semibold uppercase tracking-wide", theme.muted)}>On-site support</p>
              </div>
              <p className={cx("mt-1.5 text-[13px] font-semibold", theme.heading)}>Consultations and submissions</p>
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <Eyebrow theme={theme}>Office location</Eyebrow>
              <h3 className={cx("mt-2 text-sm font-semibold", theme.heading)}>{OFFICE_NAME}</h3>
            </div>

            <a
              href={openStreetMapHref}
              target="_blank"
              rel="noreferrer"
              className={buttonClass({ variant: "secondary", size: "sm", isDarkMode: theme.isDarkMode })}
            >
              <MapPin className="h-3.5 w-3.5" strokeWidth={2} />
              Open map
            </a>
          </div>

          <p className={cx("mt-3 text-[13px] leading-6", theme.body)}>{OFFICE_ADDRESS}</p>
          <p className={cx("mt-2 text-[13px] leading-6", theme.body)}>{OFFICE_ADDRESS_DESCRIPTION}</p>

          {mapLoading ? (
            <div
              className={cx(
                "mt-4 flex items-center gap-2.5 rounded-lg border px-3.5 py-3 text-[13px]",
                theme.surfaceMuted,
                theme.border,
                theme.body
              )}
            >
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
              <span>Loading the office map...</span>
            </div>
          ) : mapError ? (
            <div
              className={cx(
                "mt-4 rounded-lg border px-3.5 py-3 text-[13px]",
                theme.isDarkMode
                  ? "border-[#5a2434] bg-[#24101a] text-rose-200"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              )}
            >
              {mapError}
            </div>
          ) : mapLocation ? (
            <div className="mt-4 space-y-2">
              <div className={cx("leaflet-map-surface overflow-hidden rounded-lg border", theme.border)}>
                <MapContainer
                  center={[mapLocation.lat, mapLocation.lng]}
                  zoom={DEFAULT_MAP_ZOOM}
                  scrollWheelZoom={false}
                  className="h-[17rem] w-full"
                >
                  <LandingMapSizeController watchKey={mapLocation?.label || `${mapLocation.lat}:${mapLocation.lng}`} />
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <Marker position={[mapLocation.lat, mapLocation.lng]} icon={LANDING_MARKER_ICON}>
                    <Popup>
                      {/* Leaflet popups keep a white background in both themes, so
                          these colours are pinned rather than theme-driven. */}
                      <div className="max-w-[14rem] text-xs">
                        <div className="font-semibold text-[#0f172a]">{OFFICE_NAME}</div>
                        <div className="mt-1 text-[11px] text-[#475569]">{mapLocation.label}</div>
                      </div>
                    </Popup>
                  </Marker>
                </MapContainer>
              </div>
              <p className={cx("text-xs", theme.muted)}>Map preview based on the office address above.</p>
            </div>
          ) : null}
        </div>
      </div>
    </motion.div>
  );
}

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState(sectionIds[0]);
  const [contactForm, setContactForm] = useState(initialContactForm);
  const [signupModalOpen, setSignupModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { user, isAuthReady } = useAuth();
  const { isDarkMode } = useTheme();
  const theme = getTheme(isDarkMode);
  const redirectRoleId = getUserRole(user);

  const closeMenu = () => {
    setMenuOpen(false);
  };

  const openSignupModal = () => {
    setSignupModalOpen(true);
    closeMenu();
  };

  const closeSignupModal = () => {
    setSignupModalOpen(false);
  };

  const handleAuthLinkClick = () => {
    void preloadLoginBackgroundImage();
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    closeMenu();
  };

  useEffect(() => {
    void preloadLoginBackgroundImage();
  }, []);

  useEffect(() => {
    const updateActiveSection = () => {
      const marker = window.scrollY + SCROLL_SPY_OFFSET;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;

      let nextActiveSection = sectionIds[0];

      sectionIds.forEach((sectionId) => {
        const section = document.getElementById(sectionId);
        if (section && marker >= section.offsetTop) {
          nextActiveSection = sectionId;
        }
      });

      if (maxScroll > 0 && window.scrollY >= maxScroll - 16) {
        nextActiveSection = sectionIds[sectionIds.length - 1];
      }

      setActiveSection(nextActiveSection);
    };

    updateActiveSection();
    window.addEventListener("scroll", updateActiveSection, { passive: true });
    window.addEventListener("resize", updateActiveSection);

    return () => {
      window.removeEventListener("scroll", updateActiveSection);
      window.removeEventListener("resize", updateActiveSection);
    };
  }, []);

  const handleNavClick = (href) => {
    setActiveSection(getSectionIdFromHref(href));
    closeMenu();
  };

  const handleContactChange = (event) => {
    const { name, value } = event.target;

    setContactForm((current) => ({
      ...current,
      [name]: value,
    }));
  };

  const handleContactSubmit = async (event) => {
    event.preventDefault();

    const payload = {
      name: contactForm.name.trim(),
      email: contactForm.email.trim(),
      message: contactForm.message.trim(),
    };

    if (!payload.name || !payload.email || !payload.message) {
      showErrorToast({
        title: "Incomplete form",
        description: "Please complete your name, email, and message before sending.",
        id: "landing-contact-submit",
      });
      return;
    }

    setSubmitting(true);

    try {
      await api.post("contact_form.php", payload);

      setContactForm(initialContactForm);
      showSuccessToast({
        title: "Message sent",
        description: "Your message has been delivered to our team.",
        id: "landing-contact-submit",
      });
    } catch (error) {
      const errorMessage =
        String(error?.response?.data?.message ?? "").trim() ||
        "Unable to send your message right now. Please try again in a moment.";

      showErrorToast({
        title: "Send failed",
        description: errorMessage,
        id: "landing-contact-submit",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAuthReady) {
    return (
      <div className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <RouteLoadingPanel />
      </div>
    );
  }

  if (user && redirectRoleId) {
    return <Navigate to={getHomePathForRole(user || redirectRoleId)} replace />;
  }

  return (
    <div className={cx("min-h-screen transition-colors duration-300", theme.page)}>
      <header className={cx("fixed inset-x-0 top-0 z-50 border-b transition-colors duration-300", theme.header, theme.border)}>
        <Container>
          <div className="flex h-14 items-center justify-between gap-4">
            <a
              href="#home"
              onClick={() => handleNavClick("#home")}
              className="flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <img
                src={appLogo}
                alt="Guibone Accounting Services"
                className={cx("h-8 w-8 shrink-0 rounded-md border object-contain p-0.5", theme.surface, theme.border)}
              />
              <span className={cx("min-w-0 truncate text-[13px] font-semibold leading-tight", theme.heading)}>
                Guibone Accounting Services
              </span>
            </a>

            <nav
              className={cx("hidden items-center gap-0.5 rounded-lg border p-1 lg:flex", theme.surfaceMuted, theme.border)}
              aria-label="Primary navigation"
            >
              {sectionLinks.map((item) => (
                <NavLink
                  key={item.href}
                  href={item.href}
                  theme={theme}
                  active={activeSection === getSectionIdFromHref(item.href)}
                  onClick={() => handleNavClick(item.href)}
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <div className="hidden items-center gap-2 lg:flex">
              <DarkModeToggle />
              <span className={cx("mx-1 h-6 w-px", theme.divider)} aria-hidden="true" />
              <Link
                to="/login"
                onClick={handleAuthLinkClick}
                className={buttonClass({ variant: "secondary", size: "md", isDarkMode })}
              >
                Sign in
              </Link>
              <Button variant="primary" size="md" isDarkMode={isDarkMode} type="button" onClick={openSignupModal}>
                Sign up
              </Button>
            </div>

            <div className="flex items-center gap-2 lg:hidden">
              <DarkModeToggle showLabel={false} />
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-label="Toggle navigation"
                className={cx(
                  "inline-flex h-9 w-9 items-center justify-center rounded-md border transition-colors duration-200",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                  isDarkMode
                    ? "border-[#2c3c57] bg-[#111c2e] text-slate-100 hover:bg-[#16233a]"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                )}
              >
                {menuOpen ? <X className="h-4 w-4" strokeWidth={2} /> : <Menu className="h-4 w-4" strokeWidth={2} />}
              </button>
            </div>
          </div>
        </Container>

        {menuOpen ? (
          <div className={cx("border-t lg:hidden", theme.header, theme.border)}>
            <Container className="py-3">
              <nav className="grid gap-1" aria-label="Mobile navigation">
                {sectionLinks.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => handleNavClick(item.href)}
                    aria-current={activeSection === getSectionIdFromHref(item.href) ? "page" : undefined}
                    className={cx(
                      "rounded-md px-3 py-2.5 text-[13px] font-medium transition-colors duration-200",
                      activeSection === getSectionIdFromHref(item.href)
                        ? isDarkMode
                          ? "bg-[#16233a] text-emerald-300"
                          : "bg-emerald-50 text-emerald-800"
                        : isDarkMode
                          ? "text-slate-300 hover:bg-[#111c2e]"
                          : "text-slate-600 hover:bg-slate-100"
                    )}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>

              <div className={cx("my-3 h-px", theme.divider)} />

              <div className="grid gap-2">
                <Link
                  to="/login"
                  onClick={handleAuthLinkClick}
                  className={buttonClass({ variant: "secondary", size: "lg", isDarkMode, block: true })}
                >
                  Sign in
                </Link>
                <Button variant="primary" size="lg" isDarkMode={isDarkMode} block type="button" onClick={openSignupModal}>
                  Sign up
                </Button>
              </div>
            </Container>
          </div>
        ) : null}
      </header>

      <main className="pt-14">
        <Section id="home" tone="base" theme={theme}>
          <div className="grid gap-8 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-10">
            <div>
              <div
                className={cx(
                  "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold",
                  theme.surface,
                  theme.border,
                  theme.accent
                )}
              >
                <span className={cx("h-1.5 w-1.5 rounded-full", theme.dot)} />
                Professional accounting workflow support
              </div>

              <motion.h1
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4 }}
                className={cx("mt-4 text-2xl font-bold leading-tight tracking-tight sm:text-3xl", theme.heading)}
              >
                Guibone Accounting Services
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.08 }}
                className={cx("mt-4 max-w-xl text-[13px] leading-6", theme.body)}
              >
                A centralized platform to manage client records, tasks, documents, and appointments for business
                registration and accounting services.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.14 }}
                className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center"
              >
                <Link
                  to="/login"
                  onClick={handleAuthLinkClick}
                  className={buttonClass({ variant: "primary", size: "lg", isDarkMode, className: "w-full sm:w-auto" })}
                >
                  Go to sign in
                  <ArrowRight className="h-4 w-4" strokeWidth={2} />
                </Link>
                <Button
                  variant="secondary"
                  size="lg"
                  isDarkMode={isDarkMode}
                  type="button"
                  onClick={openSignupModal}
                  className="w-full sm:w-auto"
                >
                  Create client account
                </Button>
                <a
                  href="#services"
                  onClick={() => handleNavClick("#services")}
                  className={buttonClass({ variant: "ghost", size: "lg", isDarkMode, className: "w-full sm:w-auto" })}
                >
                  Explore services
                </a>
              </motion.div>

              <p className={cx("mt-5 text-xs", theme.muted)}>
                Built for admins, accountants, secretaries, and clients in one shared workspace.
              </p>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.12 }}
              className={cx("rounded-xl border p-4 shadow-sm sm:p-5", theme.surface, theme.border)}
            >
              <div className={cx("flex items-start justify-between gap-3 border-b pb-4", theme.border)}>
                <div className="min-w-0">
                  <Eyebrow theme={theme}>What you can do</Eyebrow>
                  <h2 className={cx("mt-2 text-sm font-semibold", theme.heading)}>
                    Track clients, tasks, and appointments from one dashboard.
                  </h2>
                </div>
                <IconBadge icon={ShieldCheck} theme={theme} className="hidden sm:inline-flex" />
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {heroHighlights.map((item) => (
                  <div
                    key={item.title}
                    className={cx("rounded-lg border p-3.5", theme.surfaceMuted, theme.border)}
                  >
                    <div className="flex items-center gap-2">
                      <item.icon className={cx("h-4 w-4 shrink-0", theme.accent)} strokeWidth={1.9} />
                      <h3 className={cx("text-[13px] font-semibold", theme.heading)}>{item.title}</h3>
                    </div>
                    <p className={cx("mt-1.5 text-xs leading-5", theme.body)}>{item.description}</p>
                  </div>
                ))}
              </div>

              <div className={cx("mt-4 grid grid-cols-3 gap-3 border-t pt-4", theme.border)}>
                {heroFacts.map((fact) => (
                  <div key={fact.label}>
                    <p className={cx("text-[11px] font-medium uppercase tracking-wide", theme.muted)}>{fact.label}</p>
                    <p className={cx("mt-1 text-[13px] font-semibold", theme.heading)}>{fact.value}</p>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        </Section>

        <Section id="services" tone="alt" theme={theme}>
          <SectionHeading
            theme={theme}
            eyebrow="Services"
            title="Everything you need to track registration and accounting work"
            description="Structured steps, clear progress visibility, and centralized documents for each service request."
          />

          <div className="mt-6 grid auto-rows-fr gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {serviceItems.map((item) => (
              <ServiceCard
                key={item.title}
                title={item.title}
                description={item.description}
                icon={item.icon}
                theme={theme}
              />
            ))}
          </div>

          <div className={cx("mt-8 rounded-xl border p-4 sm:p-5", theme.surfaceMuted, theme.border)}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <Eyebrow theme={theme}>How it works</Eyebrow>
                <h3 className={cx("mt-2 text-sm font-semibold", theme.heading)}>Simple steps. Clear outcomes.</h3>
              </div>
              <p className={cx("max-w-md text-[13px] leading-6", theme.body)}>
                Submit requirements, monitor progress, and receive confirmation once processing is complete.
              </p>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {workflowSteps.map((item) => (
                <motion.article
                  key={item.step}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.35 }}
                  className={cx("rounded-lg border p-4", theme.surface, theme.border)}
                >
                  <span className={cx("text-[11px] font-bold tracking-[0.16em]", theme.accent)}>{item.step}</span>
                  <h4 className={cx("mt-2 text-[13px] font-semibold", theme.heading)}>{item.title}</h4>
                  <p className={cx("mt-1.5 text-xs leading-5", theme.body)}>{item.desc}</p>
                </motion.article>
              ))}
            </div>
          </div>
        </Section>

        <Section id="about" tone="base" theme={theme}>
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
            <div>
              <SectionHeading
                theme={theme}
                eyebrow="About"
                title="A professional monitoring workflow built for accounting teams"
                description="Behind every successful business is an organized process. This platform helps teams manage tasks, clients, and schedules with clarity and accountability."
              />

              <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
                <Link
                  to="/login"
                  onClick={handleAuthLinkClick}
                  className={buttonClass({ variant: "primary", size: "md", isDarkMode, className: "w-full sm:w-auto" })}
                >
                  Access your dashboard
                  <ArrowRight className="h-4 w-4" strokeWidth={2} />
                </Link>
                <Button
                  variant="ghost"
                  size="md"
                  isDarkMode={isDarkMode}
                  type="button"
                  onClick={openSignupModal}
                  className="w-full sm:w-auto"
                >
                  Create client account
                </Button>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {aboutStats.map((stat) => (
                  <StatCard key={stat.label} label={stat.label} value={stat.value} theme={theme} />
                ))}
              </div>
            </div>

            <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {aboutHighlights.map((item) => (
                <ServiceCard
                  key={item.title}
                  title={item.title}
                  description={item.description}
                  icon={item.icon}
                  theme={theme}
                />
              ))}
            </div>
          </div>
        </Section>

        <Section id="office-location" tone="alt" theme={theme}>
          <SectionHeading
            theme={theme}
            eyebrow="Office location"
            title="Visit the accounting firm's office"
            description="Office address, business hours, and map preview for in-person consultations and document submissions."
          />

          <div className="mt-6">
            <OfficeMapCard theme={theme} />
          </div>
        </Section>

        <Section id="contact" tone="base" theme={theme} divider={false}>
          <SectionHeading
            theme={theme}
            align="center"
            eyebrow="Contact"
            title="Talk to the team"
            description="Send a message for onboarding assistance, appointment coordination, account concerns, or status follow-ups."
          />

          <div className="mt-6 grid gap-5 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
            <div className={cx("rounded-xl border p-4 sm:p-5", theme.surface, theme.border)}>
              <div className={cx("border-b pb-4", theme.border)}>
                <Eyebrow theme={theme}>Send a message</Eyebrow>
                <h3 className={cx("mt-2 text-sm font-semibold", theme.heading)}>We will direct your concern properly.</h3>
                <p className={cx("mt-1.5 text-[13px] leading-6", theme.body)}>
                  This form sends your message directly to our team for support, follow-up, and account assistance.
                </p>
              </div>

              <form onSubmit={handleContactSubmit} className="mt-4 space-y-3.5">
                <ContactInput
                  label="Name"
                  name="name"
                  value={contactForm.name}
                  onChange={handleContactChange}
                  placeholder="Enter your full name"
                  theme={theme}
                />
                <ContactInput
                  label="Email"
                  name="email"
                  type="email"
                  value={contactForm.email}
                  onChange={handleContactChange}
                  placeholder="Enter your email address"
                  theme={theme}
                />
                <ContactInput
                  label="Message"
                  name="message"
                  value={contactForm.message}
                  onChange={handleContactChange}
                  placeholder="Write your message here"
                  multiline
                  theme={theme}
                />

                <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    isDarkMode={isDarkMode}
                    disabled={submitting}
                    className="w-full sm:w-auto"
                  >
                    {submitting ? (
                      <>
                        <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} />
                        Sending...
                      </>
                    ) : (
                      "Send message"
                    )}
                  </Button>
                  <p className={cx("text-xs", theme.muted)}>Messages sent securely via our server.</p>
                </div>
              </form>
            </div>

            <div>
              <Eyebrow theme={theme}>Contact information</Eyebrow>
              <h3 className={cx("mt-2 text-sm font-semibold", theme.heading)}>Choose the best way to reach us.</h3>
              <p className={cx("mt-1.5 text-[13px] leading-6", theme.body)}>
                Use these direct details for account support, scheduling updates, and office visits.
              </p>

              <div className="mt-4 grid auto-rows-fr gap-3">
                {contactItems.map((item) => (
                  <ContactInfoItem
                    key={item.label}
                    label={item.label}
                    value={item.value}
                    description={item.description}
                    href={item.href}
                    icon={item.icon}
                    theme={theme}
                  />
                ))}
              </div>
            </div>
          </div>
        </Section>
      </main>

      <SignUpModal open={signupModalOpen} onClose={closeSignupModal} />

      <Footer onOpenSignUp={openSignupModal} />
    </div>
  );
}
