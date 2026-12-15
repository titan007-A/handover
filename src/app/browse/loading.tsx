import s from "@/components/market/market.module.css";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading listings">
      <div className={`jewel ${s.boneTop}`} />
      <div className={`wrap ${s.layout}`}>
        <div className={`${s.bone} ${s.bonePanel}`} />
        <div className={`${s.results} ${s.boneGrid}`}>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={s.bone} />
          ))}
        </div>
      </div>
    </div>
  );
}
