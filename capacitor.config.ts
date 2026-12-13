import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'info.yonkou.dash4',
  appName: 'Dash4',
  webDir: 'dist',
  android: {
    // Rappels de proximité : sans cela, Android arrête les mises à jour de position après 5 min en arrière-plan
    useLegacyBridge: true,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_dash4',
      iconColor: '#146a3f',
    },
  },
}

export default config
