import { useEffect, useEffectEvent } from "react";

interface EscapeLayer {
  priority: number;
  dismiss: () => void;
}

const layers: EscapeLayer[] = [];

function handleEscape(event: KeyboardEvent) {
  if (
    event.key !== "Escape" ||
    event.defaultPrevented ||
    event.isComposing ||
    event.repeat
  ) {
    return;
  }

  const top = layers.reduce<EscapeLayer | undefined>(
    (current, layer) =>
      !current || layer.priority >= current.priority ? layer : current,
    undefined,
  );
  if (!top) return;

  event.preventDefault();
  top.dismiss();
}

export function useEscapeDismiss(
  active: boolean,
  onDismiss: (() => void) | null,
  priority = 0,
) {
  const dismiss = useEffectEvent(() => onDismiss?.());

  useEffect(() => {
    if (!active) return;

    const layer = { priority, dismiss: () => dismiss() };
    if (layers.length === 0) window.addEventListener("keydown", handleEscape);
    layers.push(layer);

    return () => {
      layers.splice(layers.indexOf(layer), 1);
      if (layers.length === 0) {
        window.removeEventListener("keydown", handleEscape);
      }
    };
  }, [active, priority]);
}
