import React, { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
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
  { label: "Contact", href: "#contact" },
];

const getSectionIdFromHref = (href) => href.replace("#", "");
const sectionIds = sectionLinks.map((item) => getSectionIdFromHref(item.href));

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
    title: "SSS, PhilHealth & Pag-IBIG Registration",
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
  { step: "1", title: "Submit", desc: "Upload requirements and provide client details." },
  { step: "2", title: "Track", desc: "See real-time updates across tasks and appointments." },
  { step: "3", title: "Complete", desc: "Get notified when the service is finished." },
];

const initialContactForm = {
  name: "",
  email: "",
  message: "",
};

function cx(...classes) {
  return classes.filter(Boolean).join(" ");
}

function Container({ className, children }) {
  return <div className={cx("mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8", className)}>{children}</div>;
}

function NavLink({ href, children, active, onClick, isDarkMode }) {
  return (
    <a
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cx(
        "inline-flex h-10 items-center justify-center rounded-lg px-3 text-xs font-medium transition-colors duration-200",
        active
          ? isDarkMode
            ? "bg-emerald-900 text-emerald-100"
            : "bg-emerald-50 text-emerald-800"
          : isDarkMode
            ? "text-slate-300 hover:bg-slate-900 hover:text-white"
            : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
      )}
    >
      {children}
    </a>
  );
}

function MobileMenuButton({ open, onClick, isDarkMode }) {
  const Icon = open ? X : Menu;

  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "inline-flex h-10 w-10 items-center justify-center rounded-lg border shadow-sm transition-colors duration-200 lg:hidden",
        isDarkMode
          ? "border-slate-800 bg-slate-950 text-slate-100 hover:bg-slate-900"
          : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
      )}
      aria-expanded={open}
      aria-label="Toggle navigation"
    >
      <Icon className="h-5 w-5" strokeWidth={1.8} />
    </button>
  );
}

function SectionHeader({ eyebrow, title, description, align = "left", isDarkMode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.45 }}
      className={cx("max-w-3xl", align === "center" && "mx-auto text-center")}
    >
      <p className={cx("text-[0.68rem] font-semibold uppercase", isDarkMode ? "text-emerald-300" : "text-emerald-700")}>
        {eyebrow}
      </p>
      <h2 className={cx("mt-3 text-xs font-semibold sm:text-sm", isDarkMode ? "text-white" : "text-slate-950")}>
        {title}
      </h2>
      {description ? (
        <p className={cx("mt-3 text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}>
          {description}
        </p>
      ) : null}
    </motion.div>
  );
}

function StatPill({ label, value, isDarkMode }) {
  return (
    <div
      className={cx(
        "h-full rounded-lg border p-4 shadow-sm",
        isDarkMode ? "border-slate-800 bg-slate-900" : "border-slate-200 bg-white"
      )}
    >
      <p className={cx("text-[0.68rem] font-medium", isDarkMode ? "text-slate-400" : "text-slate-500")}>{label}</p>
      <p className={cx("mt-2 text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>{value}</p>
    </div>
  );
}

function FeatureCard({ title, description, icon: Icon, isDarkMode }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4 }}
      whileHover={{ y: -4 }}
      className={cx(
        "group h-full rounded-lg border p-5 shadow-sm transition-all duration-200 hover:shadow-md",
        isDarkMode
          ? "border-slate-800 bg-slate-900 hover:border-emerald-700"
          : "border-slate-200 bg-white hover:border-emerald-200"
      )}
    >
      <div
        className={cx(
          "flex h-10 w-10 items-center justify-center rounded-lg transition-transform duration-200 group-hover:-translate-y-0.5",
          isDarkMode ? "bg-emerald-900 text-emerald-100" : "bg-emerald-50 text-emerald-700"
        )}
      >
        <Icon className="h-5 w-5" strokeWidth={1.8} />
      </div>
      <h3 className={cx("mt-4 text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>{title}</h3>
      <p className={cx("mt-2 text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}>{description}</p>
    </motion.article>
  );
}

function ServiceCard({ title, description, icon: Icon, isDarkMode }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4 }}
      whileHover={{ y: -4 }}
      className={cx(
        "group flex h-full flex-col rounded-lg border p-5 shadow-sm transition-all duration-200 hover:shadow-md",
        isDarkMode
          ? "border-slate-800 bg-slate-900 hover:border-emerald-700"
          : "border-slate-200 bg-white hover:border-emerald-200"
      )}
    >
      <div className="flex items-start gap-4">
        <div
          className={cx(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 group-hover:-translate-y-0.5",
            isDarkMode ? "bg-emerald-900 text-emerald-100" : "bg-emerald-50 text-emerald-700"
          )}
        >
          <Icon className="h-5 w-5" strokeWidth={1.8} />
        </div>
        <div className="min-w-0">
          <h3 className={cx("text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>{title}</h3>
          <p className={cx("mt-2 text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}>{description}</p>
        </div>
      </div>
    </motion.article>
  );
}

function ContactInput({ label, name, value, onChange, type = "text", placeholder, multiline = false, isDarkMode }) {
  const sharedClassName = cx(
    "w-full rounded-lg border px-4 py-3 text-xs shadow-sm outline-none transition-colors duration-200 focus:ring-2 focus:ring-emerald-500",
    isDarkMode
      ? "border-slate-800 bg-slate-950 text-white placeholder:text-slate-500 focus:border-emerald-500"
      : "border-slate-300 bg-white text-slate-950 placeholder:text-slate-400 focus:border-emerald-500"
  );

  return (
    <label className="block">
      <span className={cx("mb-2 block text-xs font-semibold", isDarkMode ? "text-slate-200" : "text-slate-700")}>
        {label}
      </span>
      {multiline ? (
        <textarea
          name={name}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          rows={5}
          className={cx(sharedClassName, "min-h-[140px] resize-y")}
          required
        />
      ) : (
        <input
          type={type}
          name={name}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className={sharedClassName}
          required
        />
      )}
    </label>
  );
}

function ContactInfoItem({ label, value, description, href, icon: Icon, isDarkMode }) {
  const valueContent = href ? (
    <a
      href={href}
      className={cx(
        "text-xs font-semibold transition-colors duration-200 break-words",
        isDarkMode ? "text-white hover:text-emerald-200" : "text-slate-950 hover:text-emerald-700"
      )}
    >
      {value}
    </a>
  ) : (
    <p className={cx("text-xs font-semibold break-words", isDarkMode ? "text-white" : "text-slate-950")}>{value}</p>
  );

  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4 }}
      className={cx(
        "flex h-full items-start gap-4 rounded-lg border p-5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-md",
        isDarkMode
          ? "border-slate-800 bg-slate-900 hover:border-emerald-700"
          : "border-slate-200 bg-white hover:border-emerald-200"
      )}
    >
      <div
        className={cx(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
          isDarkMode ? "bg-emerald-900 text-emerald-100" : "bg-emerald-50 text-emerald-700"
        )}
      >
        <Icon className="h-5 w-5" strokeWidth={1.8} />
      </div>
      <div className="min-w-0">
        <p className={cx("text-[0.68rem] font-semibold uppercase", isDarkMode ? "text-slate-400" : "text-slate-500")}>{label}</p>
        <div className="mt-2">{valueContent}</div>
        <p className={cx("mt-2 text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}>{description}</p>
      </div>
    </motion.article>
  );
}

function OfficeMapCard({ isDarkMode }) {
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
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.45 }}
      className={cx(
        "rounded-lg border p-4 shadow-sm sm:p-5 lg:p-6",
        isDarkMode ? "border-slate-800 bg-slate-900" : "border-slate-200 bg-white"
      )}
    >
      <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
        <div className="overflow-hidden rounded-lg">
          <img
            src={loginBackgroundImage}
            alt="Guibone Accounting Services office"
            className="h-auto w-full rounded-lg object-contain shadow-sm"
          />
        </div>

        <div className="min-w-0">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className={cx("text-[0.68rem] font-semibold uppercase", isDarkMode ? "text-emerald-300" : "text-emerald-700")}>
                Office location
              </p>
              <h3 className={cx("mt-3 text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>
                {OFFICE_NAME}
              </h3>
              <p className={cx("mt-3 text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}>
                {OFFICE_ADDRESS}
              </p>
              <p className={cx("mt-2 text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}>
                {OFFICE_ADDRESS_DESCRIPTION}
              </p>
            </div>

            <a
              href={openStreetMapHref}
              target="_blank"
              rel="noreferrer"
              className={cx(
                "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border px-4 text-xs font-semibold shadow-sm transition-colors duration-200",
                isDarkMode
                  ? "border-slate-700 bg-slate-950 text-slate-100 hover:border-emerald-600 hover:text-emerald-200"
                  : "border-slate-300 bg-white text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
              )}
            >
              <MapPin className="h-4 w-4" strokeWidth={1.8} />
              Open map
            </a>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className={cx("rounded-lg border p-4", isDarkMode ? "border-slate-800 bg-slate-950" : "border-slate-200 bg-slate-50")}>
              <p className={cx("text-[0.68rem] font-medium", isDarkMode ? "text-slate-400" : "text-slate-500")}>Office hours</p>
              <p className={cx("mt-2 text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>{OFFICE_HOURS}</p>
            </div>
            <div className={cx("rounded-lg border p-4", isDarkMode ? "border-slate-800 bg-slate-950" : "border-slate-200 bg-slate-50")}>
              <p className={cx("text-[0.68rem] font-medium", isDarkMode ? "text-slate-400" : "text-slate-500")}>On-site support</p>
              <p className={cx("mt-2 text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>
                Consultations and document submissions
              </p>
            </div>
          </div>

          {mapLoading ? (
            <div
              className={cx(
                "mt-5 flex items-center gap-3 rounded-lg border px-4 py-4 text-xs",
                isDarkMode ? "border-slate-800 bg-slate-950 text-slate-300" : "border-slate-200 bg-slate-50 text-slate-600"
              )}
            >
              <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} />
              <span>Loading the office map...</span>
            </div>
          ) : mapError ? (
            <div
              className={cx(
                "mt-5 rounded-lg border px-4 py-4 text-xs",
                isDarkMode ? "border-rose-800 bg-rose-950 text-rose-100" : "border-rose-200 bg-rose-50 text-rose-700"
              )}
            >
              {mapError}
            </div>
          ) : mapLocation ? (
            <div className="mt-5 space-y-3">
              <div className={cx("leaflet-map-surface overflow-hidden rounded-lg border", isDarkMode ? "border-slate-800" : "border-slate-200")}>
                <MapContainer
                  center={[mapLocation.lat, mapLocation.lng]}
                  zoom={DEFAULT_MAP_ZOOM}
                  scrollWheelZoom={false}
                  className="h-[18rem] w-full"
                >
                  <LandingMapSizeController watchKey={mapLocation?.label || `${mapLocation.lat}:${mapLocation.lng}`} />
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <Marker position={[mapLocation.lat, mapLocation.lng]} icon={LANDING_MARKER_ICON}>
                    <Popup>
                      <div className="max-w-[14rem] text-xs">
                        <div className="font-semibold text-slate-900">{OFFICE_NAME}</div>
                        <div className="mt-1 text-[0.7rem] text-slate-600">{mapLocation.label}</div>
                      </div>
                    </Popup>
                  </Marker>
                </MapContainer>
              </div>
              <p className={cx("text-xs", isDarkMode ? "text-slate-400" : "text-slate-500")}>
                Map preview based on the office address above.
              </p>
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
      const marker = window.scrollY + 180;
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
    <div className={cx("min-h-screen transition-colors duration-300", isDarkMode ? "bg-slate-950" : "bg-slate-50")}>
      <header
        className={cx(
          "fixed inset-x-0 top-0 z-50 border-b shadow-sm transition-colors duration-300",
          isDarkMode ? "border-slate-800 bg-slate-950" : "border-slate-200 bg-white"
        )}
      >
        <Container className="py-3">
          <div className="flex items-center justify-between gap-3">
            <a href="#home" onClick={() => handleNavClick("#home")} className="flex min-w-0 items-center gap-3">
              <img
                src={appLogo}
                alt="Monitoring System"
                className={cx(
                  "h-10 w-10 rounded-lg border object-contain p-1 shadow-sm",
                  isDarkMode ? "border-slate-800 bg-slate-900" : "border-slate-200 bg-white"
                )}
              />
              <div className="min-w-0">
                <p className={cx("text-[0.68rem] font-semibold uppercase", isDarkMode ? "text-emerald-300" : "text-emerald-700")}>Guibone</p>
                <p className={cx("truncate text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>
                  Guibone Accounting Services
                </p>
              </div>
            </a>

            <div className="hidden items-center gap-4 lg:flex">
              <nav className="flex items-center gap-1" aria-label="Primary navigation">
                {sectionLinks.map((item) => (
                  <NavLink
                    key={item.href}
                    href={item.href}
                    isDarkMode={isDarkMode}
                    active={activeSection === getSectionIdFromHref(item.href)}
                    onClick={() => handleNavClick(item.href)}
                  >
                    {item.label}
                  </NavLink>
                ))}
              </nav>

              <div className={cx("h-7 w-px", isDarkMode ? "bg-slate-800" : "bg-slate-200")} />

              <div className="flex items-center gap-2">
                <DarkModeToggle />
                <Link
                  to="/login"
                  onClick={handleAuthLinkClick}
                  className={cx(
                    "inline-flex h-10 items-center justify-center rounded-lg border px-4 text-xs font-semibold shadow-sm transition-colors duration-200",
                    isDarkMode
                      ? "border-slate-800 bg-slate-950 text-slate-100 hover:border-emerald-600 hover:text-emerald-200"
                      : "border-slate-300 bg-white text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                  )}
                >
                  Sign in
                </Link>
                <button
                  type="button"
                  onClick={openSignupModal}
                  className="inline-flex h-10 items-center justify-center rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white shadow-sm transition-colors duration-200 hover:bg-emerald-800"
                >
                  Sign up
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 lg:hidden">
              <DarkModeToggle showLabel={false} />
              <MobileMenuButton open={menuOpen} onClick={() => setMenuOpen((v) => !v)} isDarkMode={isDarkMode} />
            </div>
          </div>

          {menuOpen ? (
            <div
              className={cx(
                "mt-3 rounded-lg border p-3 shadow-lg lg:hidden",
                isDarkMode ? "border-slate-800 bg-slate-900" : "border-slate-200 bg-white"
              )}
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <p className={cx("text-xs font-semibold", isDarkMode ? "text-slate-100" : "text-slate-950")}>Menu</p>
                  <button
                    type="button"
                    onClick={closeMenu}
                    className={cx(
                      "rounded-lg px-3 py-2 text-xs font-semibold transition-colors duration-200",
                      isDarkMode ? "text-slate-200 hover:bg-slate-800" : "text-slate-700 hover:bg-slate-100"
                    )}
                  >
                    Close
                  </button>
                </div>

                <nav className="grid gap-1" aria-label="Mobile navigation">
                  {sectionLinks.map((item) => (
                    <NavLink
                      key={item.href}
                      href={item.href}
                      isDarkMode={isDarkMode}
                      active={activeSection === getSectionIdFromHref(item.href)}
                      onClick={() => handleNavClick(item.href)}
                    >
                      {item.label}
                    </NavLink>
                  ))}
                </nav>

                <div className={cx("h-px", isDarkMode ? "bg-slate-800" : "bg-slate-200")} />

                <div className="grid gap-2">
                  <Link
                    to="/login"
                    onClick={handleAuthLinkClick}
                    className={cx(
                      "rounded-lg border px-4 py-3 text-center text-xs font-semibold transition-colors duration-200",
                      isDarkMode
                        ? "border-slate-800 text-slate-100 hover:bg-slate-950"
                        : "border-slate-300 text-slate-700 hover:bg-slate-50"
                    )}
                  >
                    Sign in
                  </Link>
                  <button
                    type="button"
                    onClick={openSignupModal}
                    className="rounded-lg bg-emerald-700 px-4 py-3 text-center text-xs font-semibold text-white transition-colors duration-200 hover:bg-emerald-800"
                  >
                    Sign up
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </Container>
      </header>

      <main className="pt-16">
        <section id="home" className={cx("scroll-mt-24 border-b", isDarkMode ? "border-slate-800 bg-slate-950" : "border-slate-200 bg-slate-50")}>
          <Container className="py-12 sm:py-16 lg:py-20">
            <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
              <div>
                <div
                  className={cx(
                    "inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold shadow-sm",
                    isDarkMode ? "border-emerald-800 bg-slate-900 text-emerald-200" : "border-emerald-200 bg-white text-emerald-800"
                  )}
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  Professional accounting workflow support
                </div>

                <motion.h1
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45 }}
                  className={cx("mt-5 max-w-3xl text-lg font-bold sm:text-xl lg:text-2xl", isDarkMode ? "text-white" : "text-slate-950")}
                >
                  Guibone Accounting Services
                  <span className={cx("block", isDarkMode ? "text-emerald-300" : "text-emerald-700")}>
                    Monitoring System
                  </span>
                </motion.h1>

                <motion.p
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.08 }}
                  className={cx("mt-5 max-w-2xl text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}
                >
                  A centralized platform to manage client records, tasks, documents, and appointments for business registration and accounting services.
                </motion.p>

                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.16 }}
                  className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center"
                >
                  <Link
                    to="/login"
                    onClick={handleAuthLinkClick}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 text-xs font-semibold text-white shadow-sm transition-colors duration-200 hover:bg-emerald-800"
                  >
                    Go to Sign in
                    <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                  </Link>
                  <button
                    type="button"
                    onClick={openSignupModal}
                    className={cx(
                      "inline-flex h-11 items-center justify-center rounded-lg border px-5 text-xs font-semibold shadow-sm transition-colors duration-200",
                      isDarkMode
                        ? "border-slate-800 bg-slate-950 text-slate-100 hover:border-emerald-600 hover:text-emerald-200"
                        : "border-slate-300 bg-white text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                    )}
                  >
                    Create Client Account
                  </button>
                  <a
                    href="#services"
                    onClick={() => handleNavClick("#services")}
                    className={cx(
                      "inline-flex h-11 items-center justify-center rounded-lg px-4 text-xs font-semibold transition-colors duration-200",
                      isDarkMode ? "text-slate-200 hover:bg-slate-900" : "text-slate-700 hover:bg-slate-100"
                    )}
                  >
                    Explore services
                  </a>
                </motion.div>

                <div className="mt-8 grid auto-rows-fr gap-3 sm:grid-cols-3">
                  <StatPill label="Workflow" value="Role-based" isDarkMode={isDarkMode} />
                  <StatPill label="Tracking" value="Real-time" isDarkMode={isDarkMode} />
                  <StatPill label="Access" value="Secure" isDarkMode={isDarkMode} />
                </div>
              </div>

              <div className="grid gap-4">
                <motion.article
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.12 }}
                  className={cx(
                    "rounded-lg border p-5 shadow-md sm:p-6",
                    isDarkMode ? "border-slate-800 bg-slate-900" : "border-slate-200 bg-white"
                  )}
                >
                  <p className={cx("text-[0.68rem] font-semibold uppercase", isDarkMode ? "text-emerald-300" : "text-emerald-700")}>
                    What you can do
                  </p>
                  <h2 className={cx("mt-3 text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>
                    Track clients, tasks, and appointments from one dashboard.
                  </h2>
                  <p className={cx("mt-3 text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}>
                    Keep work organized with clear ownership, status visibility, and document follow-ups.
                  </p>
                </motion.article>

                <div className="grid auto-rows-fr gap-4 sm:grid-cols-2">
                  <FeatureCard
                    isDarkMode={isDarkMode}
                    title="Client records"
                    description="Store profiles, requirements, and business details in a secure workspace."
                    icon={Users}
                  />
                  <FeatureCard
                    isDarkMode={isDarkMode}
                    title="Task monitoring"
                    description="Follow processing stages with updates and accountability across roles."
                    icon={ClipboardList}
                  />
                </div>

                <motion.article
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.4 }}
                  className={cx(
                    "rounded-lg border p-5 shadow-sm",
                    isDarkMode ? "border-slate-800 bg-slate-900" : "border-slate-200 bg-white"
                  )}
                >
                  <p className={cx("text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>Included workflows</p>
                  <ul className={cx("mt-4 grid gap-3 text-xs sm:grid-cols-2", isDarkMode ? "text-slate-300" : "text-slate-600")}>
                    {["Document tracking", "Appointment scheduling", "Status updates", "Role-based access"].map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <CheckCircle2 className={cx("h-4 w-4 shrink-0", isDarkMode ? "text-emerald-300" : "text-emerald-700")} strokeWidth={1.8} />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </motion.article>
              </div>
            </div>
          </Container>
        </section>

        <section id="services" className={cx("scroll-mt-24 border-b", isDarkMode ? "border-slate-800 bg-slate-900" : "border-slate-200 bg-white")}>
          <Container className="py-14 sm:py-16 lg:py-20">
            <SectionHeader
              eyebrow="Services"
              title="Everything you need to track registration and accounting work"
              description="Modernize your workflow with structured steps, clear progress visibility, and centralized documents for each service request."
              isDarkMode={isDarkMode}
            />

            <div className="mt-8 grid auto-rows-fr gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {serviceItems.map((item) => (
                <ServiceCard key={item.title} title={item.title} description={item.description} icon={item.icon} isDarkMode={isDarkMode} />
              ))}
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-[0.9fr_1.6fr] lg:items-stretch">
              <div
                className={cx(
                  "rounded-lg border p-5 shadow-sm sm:p-6",
                  isDarkMode ? "border-slate-800 bg-slate-950" : "border-slate-200 bg-slate-50"
                )}
              >
                <p className={cx("text-[0.68rem] font-semibold uppercase", isDarkMode ? "text-emerald-300" : "text-emerald-700")}>How it works</p>
                <h3 className={cx("mt-3 text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>
                  Simple steps. Clear outcomes.
                </h3>
                <p className={cx("mt-3 text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}>
                  Submit requirements, monitor progress, and receive confirmation once processing is complete.
                </p>
              </div>

              <div className="grid auto-rows-fr gap-4 sm:grid-cols-3">
                {workflowSteps.map((item) => (
                  <motion.article
                    key={item.step}
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.4 }}
                    className={cx(
                      "rounded-lg border p-5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-md",
                      isDarkMode
                        ? "border-slate-800 bg-slate-950 hover:border-emerald-700"
                        : "border-slate-200 bg-slate-50 hover:border-emerald-200"
                    )}
                  >
                    <span className={cx("inline-flex h-9 w-9 items-center justify-center rounded-lg text-xs font-semibold", isDarkMode ? "bg-emerald-900 text-emerald-100" : "bg-emerald-50 text-emerald-700")}>
                      {item.step}
                    </span>
                    <h4 className={cx("mt-4 text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>{item.title}</h4>
                    <p className={cx("mt-2 text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}>{item.desc}</p>
                  </motion.article>
                ))}
              </div>
            </div>
          </Container>
        </section>

        <section id="about" className={cx("scroll-mt-24 border-b", isDarkMode ? "border-slate-800 bg-slate-950" : "border-slate-200 bg-slate-50")}>
          <Container className="py-14 sm:py-16 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
              <div>
                <SectionHeader
                  eyebrow="About"
                  title="A professional monitoring workflow built for accounting teams"
                  description="Behind every successful business is an organized process. This platform helps teams manage tasks, clients, and schedules with clarity and accountability."
                  isDarkMode={isDarkMode}
                />

                <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Link
                    to="/login"
                    onClick={handleAuthLinkClick}
                    className={cx(
                      "inline-flex h-11 items-center justify-center rounded-lg border px-5 text-xs font-semibold shadow-sm transition-colors duration-200",
                      isDarkMode
                        ? "border-slate-800 bg-slate-950 text-slate-100 hover:border-emerald-600 hover:text-emerald-200"
                        : "border-slate-300 bg-white text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                    )}
                  >
                    Access your dashboard
                  </Link>
                  <p className={cx("text-xs", isDarkMode ? "text-slate-400" : "text-slate-500")}>
                    Already have an account? Sign in to continue.
                  </p>
                </div>
              </div>

              <div className="grid auto-rows-fr gap-4 sm:grid-cols-2">
                {aboutHighlights.map((item) => (
                  <FeatureCard
                    key={item.title}
                    title={item.title}
                    description={item.description}
                    icon={item.icon}
                    isDarkMode={isDarkMode}
                  />
                ))}
              </div>
            </div>

            <div className="mt-10 grid auto-rows-fr gap-4 sm:grid-cols-3">
              {[
                { label: "Clients", value: "Organized" },
                { label: "Tasks", value: "Trackable" },
                { label: "Appointments", value: "Scheduled" },
              ].map((stat) => (
                <StatPill key={stat.label} label={stat.label} value={stat.value} isDarkMode={isDarkMode} />
              ))}
            </div>
          </Container>
        </section>

        <section id="office-location" className={cx("scroll-mt-24 border-b", isDarkMode ? "border-slate-800 bg-slate-900" : "border-slate-200 bg-white")}>
          <Container className="py-14 sm:py-16 lg:py-20">
            <SectionHeader
              eyebrow="Office location"
              title="Visit the accounting firm's office"
              description="Find the office location, business hours, and map preview for in-person consultations and document submissions."
              isDarkMode={isDarkMode}
            />

            <div className="mt-8">
              <OfficeMapCard isDarkMode={isDarkMode} />
            </div>
          </Container>
        </section>

        <section id="contact" className={cx("scroll-mt-24", isDarkMode ? "bg-slate-950" : "bg-slate-50")}>
          <Container className="py-14 sm:py-16 lg:py-20">
            <SectionHeader
              eyebrow="Contact"
              title="Talk to the team"
              description="Send a message for onboarding assistance, appointment coordination, account concerns, or status follow-ups."
              align="center"
              isDarkMode={isDarkMode}
            />

            <div className="mt-8 grid gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
              <div
                className={cx(
                  "rounded-lg border p-5 shadow-sm sm:p-6",
                  isDarkMode ? "border-slate-800 bg-slate-900" : "border-slate-200 bg-white"
                )}
              >
                <div className={cx("border-b pb-5", isDarkMode ? "border-slate-800" : "border-slate-200")}>
                  <p className={cx("text-[0.68rem] font-semibold uppercase", isDarkMode ? "text-emerald-300" : "text-emerald-700")}>
                    Send a message
                  </p>
                  <h3 className={cx("mt-3 text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>
                    We will direct your concern properly.
                  </h3>
                  <p className={cx("mt-3 text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}>
                    This form sends your message directly to our team for support, follow-up, and account assistance.
                  </p>
                </div>
                <form onSubmit={handleContactSubmit} className="mt-5 space-y-5">
                  <ContactInput
                    label="Name"
                    name="name"
                    value={contactForm.name}
                    onChange={handleContactChange}
                    placeholder="Enter your full name"
                    isDarkMode={isDarkMode}
                  />
                  <ContactInput
                    label="Email"
                    name="email"
                    type="email"
                    value={contactForm.email}
                    onChange={handleContactChange}
                    placeholder="Enter your email address"
                    isDarkMode={isDarkMode}
                  />
                  <ContactInput
                    label="Message"
                    name="message"
                    value={contactForm.message}
                    onChange={handleContactChange}
                    placeholder="Write your message here"
                    multiline
                    isDarkMode={isDarkMode}
                  />

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="submit"
                      disabled={submitting}
                      className={cx(
                        "inline-flex h-11 w-full items-center justify-center rounded-lg px-6 text-xs font-semibold shadow-sm transition-colors duration-200 sm:w-auto",
                        submitting
                          ? "cursor-not-allowed bg-emerald-600 text-emerald-100"
                          : "bg-emerald-700 text-white hover:bg-emerald-800"
                      )}
                    >
                      {submitting ? (
                        <>
                          <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
                          Sending...
                        </>
                      ) : (
                        "Send Message"
                      )}
                    </button>
                    <p className={cx("text-xs", isDarkMode ? "text-slate-400" : "text-slate-500")}>
                      Messages sent securely via our server.
                    </p>
                  </div>
                </form>
              </div>

              <div>
                <div className="mb-5">
                  <p className={cx("text-[0.68rem] font-semibold uppercase", isDarkMode ? "text-emerald-300" : "text-emerald-700")}>
                    Contact information
                  </p>
                  <h3 className={cx("mt-3 text-xs font-semibold", isDarkMode ? "text-white" : "text-slate-950")}>
                    Choose the best way to reach us.
                  </h3>
                  <p className={cx("mt-3 text-xs leading-5", isDarkMode ? "text-slate-300" : "text-slate-600")}>
                    Use these direct details for account support, scheduling updates, and office visits.
                  </p>
                </div>

                <div className="grid auto-rows-fr gap-4">
                  {contactItems.map((item) => (
                    <ContactInfoItem
                      key={item.label}
                      label={item.label}
                      value={item.value}
                      description={item.description}
                      href={item.href}
                      icon={item.icon}
                      isDarkMode={isDarkMode}
                    />
                  ))}
                </div>
              </div>
            </div>
          </Container>
        </section>
      </main>

      <SignUpModal open={signupModalOpen} onClose={closeSignupModal} />

      <Footer onOpenSignUp={openSignupModal} />
    </div>
  );
}
