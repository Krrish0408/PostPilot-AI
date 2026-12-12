export default function StatCard({ label, value, icon: Icon, tone }) {
  return (
    <article className="stat">
      <span className={"stat-icon " + tone}>
        <Icon size={19} />
      </span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </article>
  );
}
