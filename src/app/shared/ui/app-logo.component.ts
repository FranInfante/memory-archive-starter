import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-logo',
  template: `
    <div class="logo">
      <span class="logo__mark" aria-hidden="true">
        <span></span>
        <span></span>
      </span>
      <span class="logo__copy">
        <strong>Memory Archive</strong>
        <small>starter kit</small>
      </span>
    </div>
  `,
  styles: `
    .logo {
      display: inline-flex;
      align-items: center;
      gap: 0.8rem;
    }

    .logo__mark {
      position: relative;
      width: 2.45rem;
      height: 2rem;
    }

    .logo__mark span {
      position: absolute;
      border-radius: 0.8rem;
    }

    .logo__mark span:first-child {
      inset: 0.32rem 0.75rem 0.1rem 0;
      background: linear-gradient(160deg, rgba(241, 210, 181, 0.78), rgba(214, 171, 137, 0.86));
      transform: rotate(-7deg);
      box-shadow: 0 10px 26px rgba(181, 129, 88, 0.18);
    }

    .logo__mark span:last-child {
      inset: 0 0 0.28rem 0.5rem;
      background:
        radial-gradient(circle at 72% 28%, rgba(255, 245, 214, 0.96) 0 0.18rem, transparent 0.2rem),
        linear-gradient(160deg, rgba(252, 246, 235, 0.98), rgba(237, 221, 200, 0.98));
      box-shadow: 0 14px 32px rgba(91, 62, 32, 0.16);
    }

    .logo__mark span:last-child::before {
      content: '';
      position: absolute;
      inset: auto 0.38rem 0.42rem 0.42rem;
      height: 0.54rem;
      border-radius: 0 0 0.52rem 0.52rem;
      background: linear-gradient(180deg, rgba(219, 181, 136, 0), rgba(194, 151, 109, 0.72));
      clip-path: polygon(0 100%, 28% 40%, 46% 74%, 63% 24%, 100% 100%);
    }

    .logo__mark span:last-child::after {
      content: '';
      position: absolute;
      top: 0.34rem;
      left: 0.42rem;
      width: 0.5rem;
      height: 0.1rem;
      border-radius: 999px;
      background: rgba(181, 129, 88, 0.34);
      box-shadow: 0 0.22rem 0 rgba(181, 129, 88, 0.2);
    }

    .logo__copy {
      display: grid;
      line-height: 1;
    }

    .logo__copy strong {
      font-family: var(--font-display);
      font-size: 1.15rem;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--text-primary);
    }

    .logo__copy small {
      margin-top: 0.18rem;
      text-transform: uppercase;
      letter-spacing: 0.18em;
      font-size: 0.58rem;
      color: var(--text-tertiary);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppLogoComponent {}
