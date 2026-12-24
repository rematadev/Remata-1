import Image from 'next/image';
import { Package } from 'lucide-react';
import styles from './estudio.module.css';

export function Foto({ src }: { src: string | null }) {
  return (
    <span className={styles.thumb} aria-hidden="true">
      {src ? <Image src={src} alt="" fill sizes="56px" /> : <Package size={24} />}
    </span>
  );
}
