/**
 * Admin weekly availability grid page template.
 *
 * `rulesData` is interpolated into a <script> block, so it MUST be
 * script-safe JSON: JSON.stringify(...).replace(/</g, '\\u003c')
 * (see the /admin/availability route). Do not pass raw user input.
 */

export function availabilityGrid(rulesData: string): string {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Availability - Admin Dashboard</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,200;9..144,700&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
        <style>
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }

          :root {
            --color-primary: #18181b;
            --color-accent: #10b981;
            --color-background: #fafaf9;
            --color-surface: #ffffff;
            --color-text: #18181b;
            --color-text-muted: #71717a;
            --color-border: #e4e4e7;
            --color-hover: #f4f4f5;
            --font-display: 'Fraunces', serif;
            --font-body: 'DM Sans', sans-serif;
          }

          @keyframes fadeInUp {
            from {
              opacity: 0;
              transform: translateY(20px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }

          body {
            font-family: var(--font-body);
            background: var(--color-background);
            color: var(--color-text);
            line-height: 1.6;
            background-image:
              radial-gradient(at 80% 20%, rgba(16, 185, 129, 0.08), transparent 50%),
              radial-gradient(at 20% 80%, rgba(24, 24, 27, 0.05), transparent 50%);
            min-height: 100vh;
          }

          .container {
            max-width: 1400px;
            margin: 0 auto;
            padding: 60px 24px;
            animation: fadeInUp 0.8s ease-out;
          }

          .back-link {
            color: var(--color-text-muted);
            text-decoration: none;
            font-size: 14px;
            font-weight: 500;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            margin-bottom: 32px;
            transition: all 0.3s ease;
          }

          .back-link:hover {
            color: var(--color-accent);
            transform: translateX(-4px);
          }

          header {
            margin-bottom: 40px;
          }

          h1 {
            font-family: var(--font-display);
            font-size: 42px;
            font-weight: 700;
            letter-spacing: -0.02em;
            margin-bottom: 8px;
            line-height: 1.1;
          }

          .subtitle {
            color: var(--color-text-muted);
            font-size: 16px;
          }

          .actions-bar {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 32px;
            gap: 16px;
            flex-wrap: wrap;
          }

          .btn {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 12px 24px;
            border-radius: 10px;
            font-size: 15px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
            border: none;
            text-decoration: none;
            font-family: var(--font-body);
          }

          .btn-primary {
            background: var(--color-accent);
            color: white;
          }

          .btn-primary:hover {
            background: #059669;
            transform: translateY(-1px);
            box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
          }

          .btn-primary:disabled {
            background: #a1a1aa;
            cursor: not-allowed;
            transform: none;
          }

          .btn-secondary {
            background: var(--color-surface);
            color: var(--color-text);
            border: 2px solid var(--color-border);
          }

          .btn-secondary:hover {
            background: var(--color-hover);
            border-color: var(--color-text);
          }

          .message {
            padding: 16px 20px;
            border-radius: 10px;
            margin-bottom: 24px;
            font-size: 15px;
            font-weight: 500;
            display: none;
          }

          .message.success {
            background: #d1fae5;
            color: #065f46;
            border: 2px solid #10b981;
            display: block;
          }

          .message.error {
            background: #fee2e2;
            color: #991b1b;
            border: 2px solid #ef4444;
            display: block;
          }

          .grid-container {
            background: var(--color-surface);
            border-radius: 16px;
            padding: 32px;
            box-shadow:
              0 1px 2px rgba(0, 0, 0, 0.04),
              0 4px 8px rgba(0, 0, 0, 0.04),
              0 12px 24px rgba(0, 0, 0, 0.06);
            overflow-x: auto;
          }

          .instructions {
            margin-bottom: 24px;
            padding: 16px 20px;
            background: #f0fdf4;
            border-radius: 10px;
            border: 2px solid #10b981;
            color: var(--color-text);
            font-size: 14px;
          }

          .availability-grid {
            display: grid;
            grid-template-columns: 100px repeat(7, 1fr);
            gap: 2px;
            min-width: 900px;
          }

          .grid-header {
            font-family: var(--font-display);
            font-size: 14px;
            font-weight: 700;
            text-align: center;
            padding: 16px 8px;
            background: var(--color-background);
            border-radius: 8px;
            letter-spacing: -0.01em;
          }

          .time-label {
            font-size: 12px;
            font-weight: 600;
            color: var(--color-text-muted);
            padding: 8px;
            text-align: right;
            display: flex;
            align-items: center;
            justify-content: flex-end;
          }

          .time-cell {
            background: var(--color-background);
            border: 2px solid var(--color-border);
            border-radius: 6px;
            cursor: pointer;
            transition: all 0.15s ease;
            min-height: 32px;
          }

          .time-cell:hover {
            border-color: var(--color-accent);
            transform: scale(1.02);
          }

          .time-cell.active {
            background: var(--color-accent);
            border-color: var(--color-accent);
          }

          .time-cell.active:hover {
            background: #059669;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <a href="/admin" class="back-link">← Back to Dashboard</a>

          <header>
            <h1>Weekly Availability</h1>
            <p class="subtitle">Set your available hours for each day of the week</p>
          </header>

          <div id="message-container"></div>

          <div class="instructions">
            Click cells to toggle availability. Each cell represents 15 minutes. Click and drag to select multiple cells.
          </div>

          <div class="actions-bar">
            <button type="button" class="btn btn-secondary" onclick="clearAll()">Clear All</button>
            <button type="button" class="btn btn-primary" onclick="saveAvailability()" id="save-btn">Save Changes</button>
          </div>

          <div class="grid-container">
            <div class="availability-grid" id="availability-grid">
              <div class="grid-header"></div>
              <div class="grid-header">Sunday</div>
              <div class="grid-header">Monday</div>
              <div class="grid-header">Tuesday</div>
              <div class="grid-header">Wednesday</div>
              <div class="grid-header">Thursday</div>
              <div class="grid-header">Friday</div>
              <div class="grid-header">Saturday</div>
            </div>
          </div>
        </div>

        <script>
          // Load existing rules from server
          const existingRules = ${rulesData};

          // 96 slots per day (15-minute intervals from 00:00 to 23:45)
          const SLOTS_PER_DAY = 96;
          const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

          // State: 7 days x 96 slots = 2D array
          let availabilityState = Array(7).fill(null).map(() => Array(SLOTS_PER_DAY).fill(false));

          // Mouse tracking for drag selection
          let isMouseDown = false;
          let dragMode = null; // 'select' or 'deselect'

          // Initialize grid
          function initGrid() {
            const grid = document.getElementById('availability-grid');

            // Generate time slots (00:00 to 23:45)
            for (let slot = 0; slot < SLOTS_PER_DAY; slot++) {
              const hour = Math.floor(slot / 4);
              const minute = (slot % 4) * 15;
              const timeLabel = \`\${String(hour).padStart(2, '0')}:\${String(minute).padStart(2, '0')}\`;

              // Add time label
              const labelEl = document.createElement('div');
              labelEl.className = 'time-label';
              labelEl.textContent = timeLabel;
              grid.appendChild(labelEl);

              // Add cells for each day
              for (let day = 0; day < 7; day++) {
                const cellEl = document.createElement('div');
                cellEl.className = 'time-cell';
                cellEl.dataset.day = day;
                cellEl.dataset.slot = slot;

                cellEl.addEventListener('mousedown', () => handleMouseDown(day, slot));
                cellEl.addEventListener('mouseenter', () => handleMouseEnter(day, slot));
                cellEl.addEventListener('mouseup', () => handleMouseUp());

                grid.appendChild(cellEl);
              }
            }

            // Global mouse up handler
            document.addEventListener('mouseup', () => {
              isMouseDown = false;
              dragMode = null;
            });

            // Load existing rules into state
            loadExistingRules();
            renderGrid();
          }

          function loadExistingRules() {
            existingRules.forEach(rule => {
              const day = rule.day_of_week;
              const startSlot = timeToSlot(rule.start_time);
              const endSlot = timeToSlot(rule.end_time);

              for (let slot = startSlot; slot < endSlot; slot++) {
                availabilityState[day][slot] = true;
              }
            });
          }

          function timeToSlot(timeStr) {
            const [hour, minute] = timeStr.split(':').map(Number);
            return hour * 4 + Math.floor(minute / 15);
          }

          function slotToTime(slot) {
            const hour = Math.floor(slot / 4);
            const minute = (slot % 4) * 15;
            return \`\${String(hour).padStart(2, '0')}:\${String(minute).padStart(2, '0')}\`;
          }

          function handleMouseDown(day, slot) {
            isMouseDown = true;
            const currentState = availabilityState[day][slot];
            dragMode = currentState ? 'deselect' : 'select';
            toggleCell(day, slot);
          }

          function handleMouseEnter(day, slot) {
            if (isMouseDown) {
              if (dragMode === 'select') {
                availabilityState[day][slot] = true;
              } else {
                availabilityState[day][slot] = false;
              }
              renderGrid();
            }
          }

          function handleMouseUp() {
            isMouseDown = false;
            dragMode = null;
          }

          function toggleCell(day, slot) {
            availabilityState[day][slot] = !availabilityState[day][slot];
            renderGrid();
          }

          function renderGrid() {
            for (let day = 0; day < 7; day++) {
              for (let slot = 0; slot < SLOTS_PER_DAY; slot++) {
                const cellEl = document.querySelector(\`[data-day="\${day}"][data-slot="\${slot}"]\`);
                if (availabilityState[day][slot]) {
                  cellEl.classList.add('active');
                } else {
                  cellEl.classList.remove('active');
                }
              }
            }
          }

          function clearAll() {
            if (confirm('Are you sure you want to clear all availability?')) {
              availabilityState = Array(7).fill(null).map(() => Array(SLOTS_PER_DAY).fill(false));
              renderGrid();
            }
          }

          function buildRules() {
            const rules = [];

            for (let day = 0; day < 7; day++) {
              let startSlot = null;

              for (let slot = 0; slot <= SLOTS_PER_DAY; slot++) {
                const isActive = slot < SLOTS_PER_DAY && availabilityState[day][slot];

                if (isActive && startSlot === null) {
                  // Start of a new block
                  startSlot = slot;
                } else if (!isActive && startSlot !== null) {
                  // End of a block
                  rules.push({
                    day_of_week: day,
                    start_time: slotToTime(startSlot),
                    end_time: slotToTime(slot),
                  });
                  startSlot = null;
                }
              }
            }

            return rules;
          }

          async function saveAvailability() {
            const rules = buildRules();

            // Validation
            for (const rule of rules) {
              if (rule.start_time >= rule.end_time) {
                showMessage('error', 'Invalid time range: end time must be after start time');
                return;
              }
              if (rule.day_of_week < 0 || rule.day_of_week > 6) {
                showMessage('error', 'Invalid day of week');
                return;
              }
            }

            const saveBtn = document.getElementById('save-btn');
            saveBtn.disabled = true;
            saveBtn.textContent = 'Saving...';

            try {
              const response = await fetch('/admin/availability', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ rules }),
              });

              if (response.ok) {
                showMessage('success', 'Availability saved successfully!');
              } else {
                const data = await response.json();
                showMessage('error', data.error || 'Failed to save availability');
              }
            } catch (error) {
              showMessage('error', 'Network error: ' + error.message);
            } finally {
              saveBtn.disabled = false;
              saveBtn.textContent = 'Save Changes';
            }
          }

          function showMessage(type, text) {
            const container = document.getElementById('message-container');
            container.innerHTML = '';
            const messageEl = document.createElement('div');
            messageEl.className = 'message ' + type;
            messageEl.textContent = text;
            container.appendChild(messageEl);

            if (type === 'success') {
              setTimeout(() => {
                container.innerHTML = '';
              }, 5000);
            }
          }

          // Initialize on load
          initGrid();
        </script>
      </body>
    </html>
  `;
}
