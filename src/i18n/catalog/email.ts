import { defineMessages } from './define'

export const email = defineMessages(
  {
    docket: {
      subject: 'Pengingat tenggat hukum: {title}',
      fallbackTitle: 'Tenggat hukum mendatang',
      matterLabel: 'Perkara',
      eventLabel: 'Agenda',
      startsAtLabel: 'Mulai',
      timeRemainingLabel: 'Sisa waktu',
      hoursUnit: 'jam',
      emailFailedLog: 'Surat elektronik pengingat agenda gagal dikirim',
      noSmtpLog:
        'Surat elektronik pengingat agenda tidak dikirim karena SMTP belum dikonfigurasi',
      unresolvedPicLog: 'Gagal menentukan alamat penanggung jawab agenda',
    },
    portalGrant: {
      subject: 'Akses portal perkara: {title}',
      fallbackMatterTitle: 'perkara Anda',
      greeting: 'Halo,',
      body: 'Anda diberi akses sementara untuk memantau perkara "{title}".',
      cta: 'Buka tautan berikut untuk masuk ke portal klien:',
      expiry: 'Tautan ini hanya dapat dipakai sekali dan berlaku sampai {expires}.',
      ignore: 'Jika Anda tidak meminta akses ini, abaikan email ini.',
      html: {
        greeting: 'Halo,',
        body: 'Anda diberi akses sementara untuk memantau perkara "{title}".',
        cta: 'Buka portal klien',
        expiry: 'Tautan ini hanya dapat dipakai sekali dan berlaku sampai {expires}.',
        ignore: 'Jika Anda tidak meminta akses ini, abaikan email ini.',
      },
    },
  },
)(
  {
    docket: {
      subject: 'Legal deadline reminder: {title}',
      fallbackTitle: 'Upcoming legal deadline',
      matterLabel: 'Matter',
      eventLabel: 'Event',
      startsAtLabel: 'Starts at',
      timeRemainingLabel: 'Time remaining',
      hoursUnit: 'hour(s)',
      emailFailedLog: 'Docket reminder email failed',
      noSmtpLog: 'Docket reminder was not sent because SMTP is not configured',
      unresolvedPicLog: 'Could not resolve docket PIC emails',
    },
    portalGrant: {
      subject: 'Matter portal access: {title}',
      fallbackMatterTitle: 'your matter',
      greeting: 'Hello,',
      body: 'You have been given temporary access to monitor the matter "{title}".',
      cta: 'Open the following link to sign in to the client portal:',
      expiry: 'This link can only be used once and is valid until {expires}.',
      ignore: 'If you did not request this access, please ignore this email.',
      html: {
        greeting: 'Hello,',
        body: 'You have been given temporary access to monitor the matter "{title}".',
        cta: 'Open client portal',
        expiry: 'This link can only be used once and is valid until {expires}.',
        ignore: 'If you did not request this access, please ignore this email.',
      },
    },
  },
)
