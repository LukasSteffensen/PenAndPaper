export function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <div className="coming-soon">
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  )
}
