'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { clasificarFalloCamara, restricciones, type Eleccion, type FalloCamara } from '@/lib/lives/estudio/camara';

export type Camara = {
  stream: MediaStream | null;
  fallo: FalloCamara | null;
  camaras: MediaDeviceInfo[];
  microfonos: MediaDeviceInfo[];
  eleccion: Eleccion;
  silenciado: boolean;
  abrir(cambio?: Eleccion): Promise<void>;
  girar(): void;
  silenciar(valor: boolean): void;
  apagar(): void;
};

const parar = (stream: MediaStream | null) => stream?.getTracks().forEach((t) => t.stop());

export function useCamara(): Camara {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [fallo, setFallo] = useState<FalloCamara | null>(null);
  const [dispositivos, setDispositivos] = useState<MediaDeviceInfo[]>([]);
  const [eleccion, setEleccion] = useState<Eleccion>({});
  const [silenciado, setSilenciado] = useState(false);
  const actual = useRef<MediaStream | null>(null);
  const elegido = useRef<Eleccion>({});
  const mudo = useRef(false);
  const pedido = useRef(0);

  const apagar = useCallback(() => {
    pedido.current += 1;
    parar(actual.current);
    actual.current = null;
    setStream(null);
  }, []);

  const abrir = useCallback(async (cambio: Eleccion = {}) => {
    const mio = ++pedido.current;
    elegido.current = { ...elegido.current, ...cambio };
    setEleccion(elegido.current);
    setFallo(null);
    if (!navigator.mediaDevices?.getUserMedia) return setFallo('no_soportado');
    // Algunos teléfonos no abren una cámara mientras la otra sigue en uso.
    parar(actual.current);
    actual.current = null;
    try {
      const nuevo = await navigator.mediaDevices.getUserMedia(restricciones(elegido.current));
      if (mio !== pedido.current) return parar(nuevo);
      nuevo.getAudioTracks().forEach((t) => (t.enabled = !mudo.current));
      nuevo.getTracks().forEach((t) =>
        t.addEventListener('ended', () => {
          if (actual.current !== nuevo) return;
          apagar();
          setFallo('otro');
        }),
      );
      actual.current = nuevo;
      setStream(nuevo);
      const lista = await navigator.mediaDevices.enumerateDevices();
      if (mio === pedido.current) setDispositivos(lista);
    } catch (error) {
      if (mio !== pedido.current) return;
      setStream(null);
      setFallo(clasificarFalloCamara(error));
    }
  }, [apagar]);

  useEffect(() => apagar, [apagar]);

  const camaras = dispositivos.filter((d) => d.kind === 'videoinput' && d.deviceId);

  return {
    stream,
    fallo,
    camaras,
    microfonos: dispositivos.filter((d) => d.kind === 'audioinput' && d.deviceId),
    eleccion,
    silenciado,
    abrir,
    girar() {
      const puesta = elegido.current.camaraId ?? stream?.getVideoTracks()[0]?.getSettings().deviceId;
      const indice = camaras.findIndex((c) => c.deviceId === puesta);
      const siguiente = camaras[(Math.max(indice, 0) + 1) % camaras.length];
      if (siguiente) void abrir({ camaraId: siguiente.deviceId });
    },
    silenciar(valor) {
      mudo.current = valor;
      setSilenciado(valor);
      actual.current?.getAudioTracks().forEach((t) => (t.enabled = !valor));
    },
    apagar,
  };
}
