import logoDlu from "../../assets/logo-dlu.png";
import logoItdlu from "../../assets/logo-itdlu.jpg";

// Logos of Trường Đại học Đà Lạt and its Khoa Công nghệ Thông tin; `dluOnly` keeps just the university mark.
export default function BrandLogos({ size, dluOnly = false }: { size: number; dluOnly?: boolean }) {
  return (
    <span className="brand-logos">
      <img src={logoDlu} alt="Trường Đại học Đà Lạt" width={size} height={size} />
      {!dluOnly && <img src={logoItdlu} alt="Khoa Công nghệ Thông tin" width={size} height={size} className="brand-logo-itdlu" />}
    </span>
  );
}
