// Demo mode (spec §16): the ready-made logins shown on both login screens.
export interface DemoLoginOut {
  role: 'passenger' | 'driver' | 'president' | 'admin'
  email: string
  password: string
  name: string
}
export interface DemoOut {
  logins: DemoLoginOut[]
}
