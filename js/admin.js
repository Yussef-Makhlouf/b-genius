const refreshBtn = document.getElementById('refreshBtn');
const statusEl = document.getElementById('status');
const listEl = document.getElementById('list');
const emptyEl = document.getElementById('empty');

const API_SUBMISSIONS = '/api/submissions';

async function loadSubmissions() {
  statusEl.textContent = 'Loading submissions…';
  listEl.innerHTML = '';
  emptyEl.classList.add('hidden');

  try {
    const response = await fetch(API_SUBMISSIONS);
    if (!response.ok) {
      throw new Error(`Server returned ${response.status}`);
    }

    const submissions = await response.json();
    statusEl.textContent = `${submissions.length} registration${submissions.length === 1 ? '' : 's'} loaded.`;

    if (!submissions.length) {
      emptyEl.classList.remove('hidden');
      return;
    }

    submissions
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .forEach((submission, index) => {
        const card = document.createElement('article');
        card.className = 'rounded-3xl border border-slate-200 bg-white p-6 shadow-sm';
        card.innerHTML = `
          <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <p class="text-sm font-semibold text-slate-500">#${index + 1}</p>
              <h2 class="mt-1 text-xl font-semibold text-slate-900">${escapeText(submission.fullname || 'Unknown')}</h2>
              <p class="mt-1 text-sm text-slate-600">${escapeText(submission.email || 'No email')} · ${escapeText(submission.contact_no || 'No phone')}</p>
            </div>
            <div class="text-right text-sm text-slate-500">
              <p>${new Date(submission.createdAt).toLocaleString()}</p>
              <p>${submission.terms ? 'Terms accepted' : 'Terms not accepted'}</p>
            </div>
          </div>
          <div class="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            ${smallDetail('Gender', submission.gender)}
            ${smallDetail('DOB', submission.dob)}
            ${smallDetail('Nationality', submission.nationality)}
            ${smallDetail('Interests', Array.isArray(submission.interests) ? submission.interests.join(', ') : submission.interests)}
            ${smallDetail('Message', submission.message || 'No message')}
          </div>
        `;
        listEl.appendChild(card);
      });
  } catch (error) {
    console.error(error);
    statusEl.textContent = 'Unable to load submissions. Refresh the page to try again.';
    emptyEl.classList.remove('hidden');
    emptyEl.textContent = 'There was an error loading submission data. Check the server console for details.';
  }
}

function smallDetail(label, value) {
  return `
    <div class="rounded-2xl bg-slate-50 p-4">
      <p class="text-xs uppercase tracking-[0.2em] text-slate-500">${escapeText(label)}</p>
      <p class="mt-2 text-sm text-slate-700 break-words">${escapeText(value || '—')}</p>
    </div>
  `;
}

function escapeText(value) {
  const text = String(value || '');
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

refreshBtn.addEventListener('click', loadSubmissions);
window.addEventListener('load', loadSubmissions);
