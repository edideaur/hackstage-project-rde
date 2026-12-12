// Web Animations takes milliseconds; the bundled theme can serialize times in seconds.
export function motionTiming(element: Element, speed: 'medium' | 'medium-max' | 'slow-min') {
  const styles = getComputedStyle(element);
  const time = styles.getPropertyValue(`--duration-${speed}`).trim();
  const duration = parseFloat(time) * (time.endsWith('ms') ? 1 : 1000);
  return {
    duration: Number.isFinite(duration) ? duration : 0,
    easing: styles.getPropertyValue('--ease-entrance').trim() || 'ease-out',
  };
}
