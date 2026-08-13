import type { ActiveConnectionStatus } from '../hooks/useActiveConnection';

interface ConnectionStateProps {
  status: ActiveConnectionStatus;
  error: string | null;
  toolboxAvailable: boolean;
  onRetry: () => Promise<void>;
}

interface StateContent {
  eyebrow: string;
  heading: string;
  description: string;
  tone: 'neutral' | 'success' | 'danger';
}

export default function ConnectionState({
  status,
  error,
  toolboxAvailable,
  onRetry,
}: ConnectionStateProps) {
  let content: StateContent;

  if (!toolboxAvailable) {
    content = {
      eyebrow: 'Development mode',
      heading: 'Power Platform ToolBox API unavailable',
      description:
        'This tool must be opened inside Power Platform ToolBox to access environment connections.',
      tone: 'neutral',
    };
  } else if (status === 'loading') {
    content = {
      eyebrow: 'Checking connection',
      heading: 'Detecting active environment',
      description: 'Reading the current connection from Power Platform ToolBox.',
      tone: 'neutral',
    };
  } else if (status === 'error') {
    content = {
      eyebrow: 'Connection error',
      heading: 'Unable to read the active connection',
      description: error ?? 'The active connection could not be read.',
      tone: 'danger',
    };
  } else if (status === 'connected') {
    content = {
      eyebrow: 'Connection detected',
      heading: 'Environment ready',
      description:
        'The active connection has been detected. Flow inventory will be added in the next milestone.',
      tone: 'success',
    };
  } else {
    content = {
      eyebrow: 'Ready when you are',
      heading: 'Connect to a Power Platform environment',
      description:
        'Select or create a connection in Power Platform ToolBox to begin inventorying cloud flows.',
      tone: 'neutral',
    };
  }

  return (
    <section
      className={`connection-state connection-state--${content.tone}`}
      aria-labelledby="connection-state-heading"
      aria-live="polite"
      aria-busy={status === 'loading'}
    >
      <div className="connection-state__graphic" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <p className="eyebrow">{content.eyebrow}</p>
      <h2 id="connection-state-heading">{content.heading}</h2>
      <p>{content.description}</p>
      {status === 'error' && toolboxAvailable ? (
        <button className="retry-button" type="button" onClick={() => void onRetry()}>
          Retry
        </button>
      ) : null}
    </section>
  );
}
