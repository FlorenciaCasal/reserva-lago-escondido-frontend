type Props = {
  imageUrl?: string | null;
  videoUrl?: string | null;
  preserveAdvanceVideo?: boolean;
};

export default function MainMediaGuidance({ imageUrl, videoUrl, preserveAdvanceVideo = false }: Props) {
  return (
    <div className="space-y-3">
      <p className="text-xs leading-5 text-neutral-400">
        Elegí una imagen o un video de YouTube como contenido principal.
      </p>
      {imageUrl && videoUrl && (
        <div role="status" className="rounded-lg border border-amber-800 bg-amber-950/40 p-3 text-sm text-amber-100">
          <p className="font-semibold">Elegí el contenido multimedia principal</p>
          <p className="mt-1 leading-6">
            {preserveAdvanceVideo
                ? "Si conservás ambos medios, se mostrarán juntos en el carrusel del avance."
              : "Seleccioná una imagen o un video como contenido principal. Si conservás ambos, solo se mostrará la imagen. Podés incorporar el contenido restante a la galería multimedia."}
          </p>
        </div>
      )}
    </div>
  );
}
