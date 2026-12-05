import { useEffect, useRef, useState } from "react";
import ScrollTrigger from "gsap/ScrollTrigger";
import HoverLinks from "./HoverLinks";
import gsap from "gsap";
import ScrollSmoother from "gsap/ScrollSmoother";
import { IoEyeOutline } from "react-icons/io5";
import { fetchLiveTelemetry } from "../lib/analytics/fetchLiveTelemetry";
import "./styles/Navbar.css";

gsap.registerPlugin(ScrollSmoother, ScrollTrigger);
export let smoother: ScrollSmoother;

/** Eye badge polls live active watchers frequently. */
const EYE_COUNT_REFRESH_MS = 2_000;

interface NavbarProps {
  onLiveClick?: () => void;
}

const Navbar = ({ onLiveClick }: NavbarProps) => {
  const [liveCount, setLiveCount] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const refreshLiveCountRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    smoother = ScrollSmoother.create({
      wrapper: "#smooth-wrapper",
      content: "#smooth-content",
      smooth: 1.7,
      speed: 1.7,
      effects: true,
      autoResize: true,
      ignoreMobileResize: true,
    });

    smoother.scrollTop(0);
    smoother.paused(true);

    let links = document.querySelectorAll(".header ul a[data-href]");
    links.forEach((elem) => {
      let element = elem as HTMLAnchorElement;
      element.addEventListener("click", (e) => {
        setMenuOpen(false);
        const section = element.getAttribute("data-href");
        if (window.innerWidth > 1024 && section) {
          e.preventDefault();
          smoother.scrollTo(section, true, "top top");
        }
      });
    });
    const onResize = () => {
      if (window.innerWidth >= 768) {
        setMenuOpen(false);
      }
      ScrollSmoother.refresh(true);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let inFlight: AbortController | null = null;
    let timer: number | null = null;

    const loadCount = async (force = false) => {
      if (document.visibilityState === "hidden") return;
      if (inFlight) {
        if (!force) return;
        inFlight.abort();
      }

      const controller = new AbortController();
      inFlight = controller;
      try {
        const payload = await fetchLiveTelemetry(controller.signal);
        if (!cancelled) {
          // Eye badge = currently live watchers (60s last_seen window), not totals.
          setLiveCount(payload.overview.activeWatchers);
        }
      } catch {
        // Keep last known count; eye button still opens the modal.
      } finally {
        if (inFlight === controller) inFlight = null;
      }
    };

    refreshLiveCountRef.current = () => {
      void loadCount(true);
    };

    const start = () => {
      if (timer != null) window.clearInterval(timer);
      timer = window.setInterval(() => {
        void loadCount(false);
      }, EYE_COUNT_REFRESH_MS);
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (timer != null) {
          window.clearInterval(timer);
          timer = null;
        }
        inFlight?.abort();
        inFlight = null;
        return;
      }
      void loadCount(true);
      start();
    };

    void loadCount(true);
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      refreshLiveCountRef.current = null;
      if (timer != null) window.clearInterval(timer);
      inFlight?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <>
      <div className={`header${menuOpen ? " is-menu-open" : ""}`}>
        <a href="/#" className="navbar-title" data-cursor="disable">
          <span className="navbar-brand-mark" aria-hidden="true" />
          <span>ROHIT</span>
        </a>
        <a
          href="mailto:rc11102003@gmail.com"
          className="navbar-connect"
          data-cursor="disable"
        >
          rc11102003@gmail.com
        </a>
        <div className="navbar-actions">
          <ul id="primary-nav-links" className={menuOpen ? "is-open" : ""}>
            <li>
              <a data-href="#about" href="#about">
                <HoverLinks text="ABOUT" />
              </a>
            </li>
            <li>
              <a data-href="#skills" href="#skills">
                <HoverLinks text="SKILLS" />
              </a>
            </li>
            <li>
              <a data-href="#work" href="#work">
                <HoverLinks text="WORK" />
              </a>
            </li>
            <li>
              <a data-href="#contact" href="#contact">
                <HoverLinks text="CONTACT" />
              </a>
            </li>
          </ul>
          <button
            type="button"
            className={`navbar-eye-btn${
              liveCount != null && liveCount > 0 ? " is-live" : ""
            }`}
            data-cursor="disable"
            onClick={() => {
              setMenuOpen(false);
              refreshLiveCountRef.current?.();
              onLiveClick?.();
            }}
            aria-label={`Open live visitor telemetry${
              liveCount != null ? `, ${liveCount} watching now` : ""
            }`}
            title={
              liveCount != null
                ? `${liveCount} live now`
                : "Live visitor telemetry"
            }
          >
            <span className="navbar-eye-live-dot" aria-hidden="true" />
            <IoEyeOutline className="navbar-eye-icon" aria-hidden="true" />
            <span className="navbar-eye-count">
              {liveCount == null ? "—" : liveCount.toLocaleString("en-IN")}
            </span>
          </button>
          <button
            type="button"
            className={`navbar-menu-toggle${menuOpen ? " is-open" : ""}`}
            aria-expanded={menuOpen}
            aria-controls="primary-nav-links"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            data-cursor="disable"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <span />
            <span />
          </button>
        </div>
      </div>

      <div className="landing-circle1"></div>
      <div className="landing-circle2"></div>
      <div className="nav-fade"></div>
    </>
  );
};

export default Navbar;
