import { ui, state, reload } from './store'
import { pageHeader, primaryBtn, btn, searchBox, rowActions } from './actions'
import { isManager, apiJson, api } from './session'
import { renderCurrentViewKeepFocus } from './students'
import { statusBadge, badge, fmtDate, emptyState, num } from './format'
import { openModal, modalShell, closeModal } from './dialogs'
import { field, textareaInput, textInput } from './fields'
import { comboInput } from './combobox'
import { enrollmentComboOptions } from './options'
import { formButtons, submitForm, reasonPrompt } from './forms'
import { showToast } from './notifications'
import { renderCurrentView } from './navigation'
import { mount } from './runtime'
export { renderCertificates }

function renderCertificates() {
  const term = ui.certificateSearch.toLowerCase()
  const rows = state.certificates.filter(
    (c) =>
      !term ||
      [c.certificateNumber, c.studentName, c.studentCode, c.courseName]
        .join(' ')
        .toLowerCase()
        .includes(term),
  )
  return (
    <>
      {pageHeader(
        'Certificates',
        `${state.certificates.length} certificates issued`,
        <>
          {isManager()
            ? primaryBtn(
                'Issue certificate',
                () => {
                  openCertificateForm()
                },
                'fa-award',
              )
            : ''}
          {btn(
            'Verify certificate',
            () => {
              openVerifyCertificate()
            },
            'secondary',
            'fa-magnifying-glass',
          )}
        </>,
      )}
      {
        <>
          <div className="flex flex-wrap gap-3 mb-4">
            {searchBox(
              ui.certificateSearch,
              (event) => {
                ui.certificateSearch = event.currentTarget.value
                renderCurrentViewKeepFocus(event.currentTarget)
              },
              'Search certificate, student or course…',
            )}
          </div>
          {rows.length ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {rows.map((c) => (
                <section
                  className={`bg-white rounded-2xl border border-slate-200 p-5 ${c.isRevoked ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center text-xl">
                      <i className="fa-solid fa-award"></i>
                    </div>
                    {statusBadge(c.isRevoked ? 'Revoked' : 'Active')}
                  </div>
                  <h4 className="font-semibold text-slate-900 mt-3">{c.studentName}</h4>
                  <p className="text-sm text-slate-500">
                    {c.courseName} · {c.intakeName}
                  </p>
                  <p className="text-xs text-slate-400 font-mono mt-1">
                    {c.certificateNumber} · {c.studentCode}
                  </p>
                  <p className="text-sm mt-3">
                    {badge(c.classification, 'amber')}{' '}
                    <span className="text-slate-500">Issued {fmtDate(c.issueDate)}</span>
                  </p>
                  {c.isRevoked ? (
                    <p className="text-xs text-rose-600 mt-2">Revoked: {c.revokeReason || ''}</p>
                  ) : (
                    ''
                  )}
                  <div className="flex flex-wrap gap-2 mt-4">
                    {rowActions([
                      {
                        label: 'View / Print',
                        icon: 'fa-eye',
                        onClick: () => {
                          viewCertificate(c.id)
                        },
                      },
                      isManager() && !c.isRevoked
                        ? {
                            label: 'Revoke',
                            icon: 'fa-ban',
                            danger: true,
                            onClick: () => {
                              revokeCertificate(c.id)
                            },
                          }
                        : null,
                    ])}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            emptyState(
              'fa-award',
              'No certificates found',
              'Certificates can be issued when a student has Completed their course, all stages are paid and exams are passed.',
              isManager() ? (
                <div className="mt-4">
                  {primaryBtn(
                    'Issue certificate',
                    () => {
                      openCertificateForm()
                    },
                    'fa-award',
                  )}
                </div>
              ) : (
                ''
              ),
            )
          )}
        </>
      }
    </>
  )
}

function openCertificateForm() {
  const eligible = state.enrollments.filter((e) => e.status === 'Completed' && e.allStagesPaid)
  if (!eligible.length) {
    openModal(
      modalShell(
        'Issue Certificate',
        <p className="text-sm text-slate-600">
          No student is ready for a certificate yet. Their course must be <strong>Completed</strong> with{' '}
          <strong>all stages paid</strong> (and passed exams for exam courses).
        </p>,
        btn('Close', () => {
          closeModal()
        }),
      ),
    )
    return
  }
  openModal(
    modalShell(
      'Issue Certificate',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const enrollment = eligible.find((e) => e.id === num(fd.get('enrollmentId')))
            const result = await apiJson('/api/certificates', 'POST', {
              studentId: enrollment.studentId,
              enrollmentId: enrollment.id,
              courseId: enrollment.courseId,
              intakeId: enrollment.intakeId,
              notes: fd.get('notes').trim(),
            })
            closeModal()
            showToast('Certificate issued.', 'success')
            await reload(['certificates'])
            renderCurrentView()
            const certId = result?.certificate?.id
            if (certId) viewCertificate(certId)
          })
        }
        id="certificate-form"
        style={{ display: 'grid', rowGap: '20px' }}
      >
        {field(
          'Student *',
          comboInput('enrollmentId', enrollmentComboOptions(eligible), '', {
            placeholder: 'Select student',
            required: true,
            forceCombo: true,
          }),
          'Completed course, all stages paid. Classification is calculated from exam results.',
        )}
        {field('Notes', textareaInput('notes', '', { maxLength: 2000 }))}
        {formButtons('Issue Certificate')}
      </form>,
    ),
  )
}
function viewCertificate(certificateId) {
  const c = state.certificates.find((x) => x.id === certificateId)
  if (!c) return
  openModal(
    modalShell(
      'Certificate',
      <div className="border-4 border-double border-amber-300 rounded-2xl p-8 text-center bg-amber-50/40">
        <img
          src="/images/tanaad-logo.jpg"
          alt="Tanaad College"
          className="w-20 h-20 rounded-full mx-auto border-2 border-emerald-500 object-cover"
        />
        <h3 className="text-2xl font-semibold tracking-wide mt-4">TANAAD COLLEGE</h3>
        <p className="text-xs font-bold text-emerald-700 tracking-widest uppercase">
          Center of Leading IT &amp; Technology
        </p>
        <p className="mt-6 text-sm text-slate-500">This is to certify that</p>
        <p className="text-3xl font-semibold text-slate-900 mt-2">{c.studentName}</p>
        <p className="text-sm text-slate-500 mt-3">has successfully completed</p>
        <p className="text-xl font-bold text-slate-900 mt-1">{c.courseName}</p>
        <p className="mt-4">{badge(c.classification, 'amber')}</p>
        <div className="grid grid-cols-3 gap-3 text-xs mt-8 text-slate-600">
          <div>
            <p className="font-bold">Certificate No.</p>
            <p className="font-mono">{c.certificateNumber}</p>
          </div>
          <div>
            <p className="font-bold">Student ID</p>
            <p className="font-mono">{c.studentCode}</p>
          </div>
          <div>
            <p className="font-bold">Issue Date</p>
            <p>{fmtDate(c.issueDate)}</p>
          </div>
        </div>
        {c.isRevoked ? (
          <p className="mt-6 font-semibold text-rose-600">REVOKED — {c.revokeReason || ''}</p>
        ) : (
          ''
        )}
      </div>,
      <>
        {btn('Close', () => {
          closeModal()
        })}
        {btn(
          'Print Certificate',
          () => {
            printCertificate(c.id)
          },
          'green',
          'fa-print',
        )}
      </>,
    ),
    true,
  )
}
function printCertificate(certificateId) {
  const c = state.certificates.find((x) => x.id === certificateId)
  if (!c) return
  mount(
    document.getElementById('print-area'),
    <div
      className="cert-view"
      style={{
        border: '6px double #d4af37',
        padding: '48px',
        textAlign: 'center',
        maxWidth: '900px',
        margin: '0 auto',
      }}
    >
      <h1 style={{ fontSize: '32px', margin: '0' }}>TANAAD COLLEGE</h1>
      <p style={{ letterSpacing: '2px' }}>CENTER OF LEADING IT &amp; TECHNOLOGY</p>
      <p style={{ marginTop: '36px' }}>This is to certify that</p>
      <h2 style={{ fontSize: '36px', margin: '8px 0' }}>{c.studentName}</h2>
      <p>has successfully completed</p>
      <h3 style={{ fontSize: '24px', margin: '8px 0' }}>{c.courseName}</h3>
      <p>
        <strong>{c.classification}</strong>
      </p>
      <table style={{ width: '100%', marginTop: '40px', fontSize: '13px' }}>
        <tr>
          <td>
            Certificate No.
            <br />
            <strong>{c.certificateNumber}</strong>
          </td>
          <td>
            Student ID
            <br />
            <strong>{c.studentCode}</strong>
          </td>
          <td>
            Issue Date
            <br />
            <strong>{fmtDate(c.issueDate)}</strong>
          </td>
        </tr>
      </table>
      {c.isRevoked ? (
        <p style={{ color: '#c00', fontWeight: 'bold' }}>REVOKED — {c.revokeReason || ''}</p>
      ) : (
        ''
      )}
    </div>,
  )
  window.print()
}
async function revokeCertificate(certificateId) {
  const reason = await reasonPrompt('Revoke Certificate', 'Reason for revoking this certificate *')
  if (!reason) return
  try {
    await apiJson(`/api/certificates/${certificateId}/revoke`, 'POST', { reason })
    showToast('Certificate revoked.', 'success')
    await reload(['certificates'])
    renderCurrentView()
  } catch (err) {
    showToast(err.message, 'error')
  }
}
function openVerifyCertificate() {
  openModal(
    modalShell(
      'Verify Certificate',
      <form
        noValidate
        onSubmit={(event) =>
          submitForm(event, async (fd) => {
            const number = fd.get('number').trim()
            const result = await api(`/api/certificates/verify/${encodeURIComponent(number)}`)
            const box = document.getElementById('verify-result')
            const c = result.certificate
            mount(
              box,
              <div
                className={`rounded-2xl px-4 py-3 text-sm font-semibold ${result.valid ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}
              >
                {result.message || (result.valid ? 'Certificate is valid.' : 'Certificate is not valid.')}
                {c ? (
                  <span className="block mt-1 font-normal">
                    {c.studentName} · {c.courseName} · {c.classification} · issued {fmtDate(c.issueDate)}
                  </span>
                ) : (
                  ''
                )}
              </div>,
            )
          })
        }
        id="verify-form"
        style={{ display: 'grid', rowGap: '20px' }}
      >
        {field(
          'Certificate number *',
          textInput('number', '', { required: true, placeholder: 'TC-CERT-2027-00001' }),
        )}
        <div id="verify-result"></div>
        {formButtons('Verify')}
      </form>,
    ),
    'sm',
  )
}
