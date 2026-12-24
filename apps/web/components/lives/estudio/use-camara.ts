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
  /** Lo que hoy no llega a la emisión. */
  falta: { video: boolean; audio: boolean };
  abrir(cambio?: Eleccion): Promise<void>;
  /** Vuelve a pedir solo lo que se perdió, sin cortar lo que sigue andando. */
  recuperar(): Promise<void>;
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

  // Perder una pista no apaga la otra: la emisión sigue con lo que quede.
  const vigilar = useCallback((nuevo: MediaStream) => {
    nuevo.getTracks().forEach((pista) =>
      pista.addEventListener('ended', () => {
        const puesto = actual.current;
        if (!puesto?.getTracks().includes(pista)) return;
        const resto = new MediaStream(puesto.getTracks().filter((t) => t !== pista));
        actual.current = resto;
        setStream(resto);
      }),
    );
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
      vigilar(nuevo);
      actual.current = nuevo;
      setStream(nuevo);
      const lista = await navigator.mediaDevices.enumerateDevices();
      if (mio === pedido.current) setDispositivos(lista);
    } catch (error) {
      if (mio !== pedido.current) return;
      setStream(null);
      setFallo(clasificarFalloCamara(error));
    }
  }, [vigilar]);

  const recuperar = useCallback(async () => {
    const puesto = actual.current;
    // El dispositivo elegido puede ser el que se desconectó: se pide el que haya.
    if (!puesto?.getTracks().length) return abrir({ camaraId: undefined, microfonoId: undefined });
    const video = !puesto.getVideoTracks().length;
    const audio = !puesto.getAudioTracks().length;
    if (!video && !audio) return;
    const mio = ++pedido.current;
    elegido.current = { ...elegido.current, ...(video && { camaraId: undefined }), ...(audio && { microfonoId: undefined }) };
    setEleccion(elegido.current);
    setFallo(null);
    try {
      const pedir = restricciones(elegido.current);
      const nuevo = await navigator.mediaDevices.getUserMedia({ video: video && pedir.video, audio: audio && pedir.audio });
      if (mio !== pedido.current) return parar(nuevo);
      nuevo.getAudioTracks().forEach((t) => (t.enabled = !mudo.current));
      vigilar(nuevo);
      const junto = new MediaStream([...(actual.current?.getTracks() ?? []), ...nuevo.getTracks()]);
      actual.current = junto;
      setStream(junto);
    } catch (error) {
      if (mio === pedido.current) setFallo(clasificarFalloCamara(error));
    }
  }, [abrir, vigilar]);

  useEffect(() => apagar, [apagar]);

  const camaras = dispositivos.filter((d) => d.kind === 'videoinput' && d.deviceId);

  return {
    stream,
    fallo,
    camaras,
    microfonos: dispositivos.filter((d) => d.kind === 'audioinput' && d.deviceId),
    eleccion,
    silenciado,
    falta: { video: !stream?.getVideoTracks().length, audio: !stream?.getAudioTracks().length },
    abrir,
    recuperar,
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
