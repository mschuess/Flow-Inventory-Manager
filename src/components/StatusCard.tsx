interface StatusCardProps {
  label: string;
  value: string;
  tone?: 'neutral' | 'success' | 'muted' | 'danger';
}

export default function StatusCard({ label, value, tone = 'neutral' }: StatusCardProps) {
  return (
    <article className={`status-card status-card--${tone}`}>
      <p>{label}</p>
      <strong>{value}</strong>
    </article>
  );
}
