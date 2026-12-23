export function resolveRealtimeConfig(location, env = {}) {
  const backendUrl = env.VITE_BACKEND_URL?.trim();
  const isGitHubPages = location.hostname.endsWith('.github.io');
  return {
    transport: backendUrl ? 'socket' : (env.VITE_SYNC_TRANSPORT === 'mqtt' || isGitHubPages ? 'mqtt' : 'socket'),
    backendUrl: backendUrl || location.origin,
    brokerUrl: env.VITE_MQTT_URL?.trim() || 'wss://broker.emqx.io:8084/mqtt',
  };
}
