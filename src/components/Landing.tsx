import { PropsWithChildren } from "react";
import "./styles/Landing.css";

const Landing = ({ children }: PropsWithChildren) => {
  return (
    <>
      <div className="landing-section" id="landingDiv">
        <div className="landing-aurora" aria-hidden="true" />
        <div className="landing-container">
          <div className="landing-studio-meta" aria-hidden="true">
            <span>00 // STUDIO PORTFOLIO</span>
            <span>iOS · FLUTTER · MOBILE ARCHITECTURE</span>
          </div>
          <div className="landing-intro">
            <h2>Hello! I&apos;m</h2>
            <h1>
              ROHIT
              <br />
              <span>&nbsp;</span>
            </h1>
          </div>
          <div className="landing-info">
            <p className="landing-role-eyebrow">A Professional</p>
            <div className="landing-role-display">
              <div className="landing-role-row landing-role-row--accent">
                <div
                  className="landing-role-viewport"
                  data-role-carousel="platform"
                >
                  <span className="landing-role-item is-active">iOS</span>
                  <span className="landing-role-item">Flutter</span>
                </div>
              </div>
              <div className="landing-role-row landing-role-row--title">
                <div
                  className="landing-role-viewport"
                  data-role-carousel="title"
                >
                  <span className="landing-role-item is-active">Developer</span>
                  <span className="landing-role-item">Engineer</span>
                </div>
              </div>
            </div>
          </div>
          <div className="landing-scroll-cue" aria-hidden="true">
            <span className="landing-scroll-line" />
            <span>Scroll to explore</span>
          </div>
        </div>
        {children}
      </div>
    </>
  );
};

export default Landing;
