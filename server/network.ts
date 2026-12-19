// Which of the laptop's addresses the phones should use. Windows laptops often have extra network
// adapters (VPNs, WSL, Hyper-V, VirtualBox) and the first one listed is not always the Wi-Fi.

import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';

export interface LanCandidate { iface: string; address: string; score: number; why: string }

const VIRTUAL = /vEthernet|WSL|Hyper-V|VirtualBox|VMware|vmnet|vboxnet|docker|br-|veth|utun|tun|tap|Tailscale|ZeroTier|Hamachi|VPN|NordLynx|WireGuard|wg\d|Loopback|Bluetooth/i;
const WIFI = /Wi-?Fi|WLAN|Wireless|wlan|wlp|^en0$/i;
const WIRED = /Ethernet|^eth|^en\d|^enp/i;

function isPrivate(ip: string) {
  return /^192\.168\./.test(ip) || /^10\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
}

/** Every IPv4 address phones might reach, best first. */
export function lanCandidates(list: Record<string, NetworkInterfaceInfo[] | undefined> = networkInterfaces()): LanCandidate[] {
  const out: LanCandidate[] = [];
  for (const [iface, nets] of Object.entries(list)) {
    for (const net of nets ?? []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      const ip = net.address;
      if (/^169\.254\./.test(ip)) { out.push({ iface, address: ip, score: -10, why: 'no address from the router' }); continue; }
      let score = isPrivate(ip) ? 10 : 0;
      let why = isPrivate(ip) ? 'home network' : 'not a home network address';
      if (VIRTUAL.test(iface)) { score -= 20; why = 'virtual adapter or VPN'; }
      else if (WIFI.test(iface)) { score += 5; why = 'Wi-Fi'; }
      else if (WIRED.test(iface)) { score += 4; why = 'cable'; }
      if (/^172\./.test(ip) && score < 15) score -= 3; // 172.x is mostly Docker/WSL
      out.push({ iface, address: ip, score, why });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

export function lanAddress(list?: Record<string, NetworkInterfaceInfo[] | undefined>): string {
  const best = lanCandidates(list)[0];
  return best && best.score > -10 ? best.address : 'localhost';
}
