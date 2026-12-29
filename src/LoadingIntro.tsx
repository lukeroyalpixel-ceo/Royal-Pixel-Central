
import "./LoadingIntro.css";

interface LoadingIntroProps {
  isExiting?: boolean;
}

function LoadingIntro({ isExiting = false }: LoadingIntroProps) {
  return (
    <div className={`royal-intro ${isExiting ? "royal-intro-exit" : ""}`}>
      <div className="royal-intro-background">
        <div className="royal-intro-glow" />
        <div className="royal-intro-grid" />

        <div className="royal-intro-light royal-intro-light-one" />
        <div className="royal-intro-light royal-intro-light-two" />

        <div className="royal-intro-line royal-intro-line-left" />
        <div className="royal-intro-line royal-intro-line-right" />

        <div className="royal-intro-particles">
          {Array.from({ length: 35 }, (_, index) => (
            <span
              key={index}
              style={{
                left: `${(index * 37) % 100}%`,
                top: `${(index * 61) % 100}%`,
                animationDelay: `${(index % 9) * 0.45}s`,
                animationDuration: `${5 + (index % 6)}s`,
              }}
            />
          ))}
        </div>
      </div>

      <div className="royal-intro-rings">
        <div className="royal-intro-ring royal-intro-ring-one" />
        <div className="royal-intro-ring royal-intro-ring-two" />
        <div className="royal-intro-ring royal-intro-ring-three" />
      </div>

      <div className="royal-intro-content">
        <div className="royal-intro-overline">
          <span />
          ESTABLISHED FOR EXCELLENCE
          <span />
        </div>

        <div className="royal-intro-logo">
          <div className="royal-intro-logo-glow" />
          <img
            src="/royal-pixel-logo.png"
            alt="Royal Pixel Management Group LLC"
          />
          <div className="royal-intro-logo-sweep" />
        </div>

        <div className="royal-intro-divider">
          <span />
          <span />
          <span />
        </div>

        <div className="royal-intro-heading">
          <p className="royal-intro-welcome">WELCOME TO</p>
          <h1>
            ROYAL <span>PIXEL</span>
          </h1>
          <p className="royal-intro-subtitle">
            MANAGEMENT GROUP LLC
          </p>
        </div>

        <p className="royal-intro-tagline">
          BUILDING WORLDS. CREATING EXPERIENCES.
        </p>

        <div className="royal-intro-loader">
          <div className="royal-intro-loader-track">
            <span />
          </div>
          <p>INITIALIZING EXPERIENCE</p>
        </div>
      </div>

      <div className="royal-intro-footer">
        <span>RPMG</span>
        <span className="royal-intro-footer-line" />
        <span>ROYAL PIXEL MANAGEMENT GROUP LLC</span>
        <span className="royal-intro-footer-line" />
        <span>EST. 2026</span>
      </div>
    </div>
  );
}

export default LoadingIntro;
