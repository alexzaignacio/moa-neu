function doGet() {
  const template = HtmlService.createTemplateFromFile('index');
  const userEmail = Session.getActiveUser().getEmail();
  if (userEmail && userEmail.endsWith('@neu.edu.ph')) {
    template.isLoggedIn = true;
  } else {
    template.isLoggedIn = false;
  }
  return template
    .evaluate()
    .setTitle('NEU MOA Portal')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
function hashPassword(password) {
  const hashBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, password);
  // Convert bytes to stable hex string
  return hashBytes.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
}
function loginWithCredentials(email, password) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const userSheet = ss.getSheetByName('USERS');
    if (!userSheet) throw new Error('USERS sheet not found');
    const users = userSheet.getDataRange().getValues();
    const userRow = users.find(row => row[0] === email);
    if (!userRow) throw new Error('User not found');
    if (hashPassword(password) !== userRow[4]) throw new Error('Invalid password');
    const context = {
      email: userRow[0],
      role: userRow[1],
      isBlocked: userRow[2],
      canMaintainMOA: userRow[3]
    };
    if (context.isBlocked) throw new Error('Account blocked');
    return fetchAppData({}, context);
  } catch (e) {
    return { error: e.message };
  }
}
function getUserContext() {
  const email = Session.getActiveUser().getEmail();
  if (!email.endsWith('@neu.edu.ph')) {
    throw new Error('Please use institutional email to login.');
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let userSheet = ss.getSheetByName('USERS');
  if (!userSheet) {
    userSheet = ss.insertSheet('USERS');
    userSheet.appendRow(['Email', 'Role', 'IsBlocked', 'CanMaintainMOA', 'Password']);
  }
  const users = userSheet.getDataRange().getValues();
  let userRow = users.find(row => row[0] === email);
  if (!userRow) {
    userSheet.appendRow([email, 'Student', false, false, '']);
    userRow = [email, 'Student', false, false, ''];
  }
  return {
    email: userRow[0],
    role: userRow[1],
    isBlocked: userRow[2],
    canMaintainMOA: userRow[3]
  };
}
function getCategory(status) {
  const approved = ['Signed by President', 'On-going notarization', 'No notarization needed'];
  const processing = ['Awaiting signature by HTE partner', 'Sent to Legal Office for review', 'Sent to VPAA/OP for approval'];
  const expired = ['No renewal done'];
  if (approved.includes(status)) return 'APPROVED';
  if (processing.includes(status)) return 'PROCESSING';
  if (expired.includes(status)) return 'EXPIRED';
  return 'UNKNOWN';
}
function parseDate(value) {
  if (value instanceof Date) return value;
  if (typeof value !== 'string' || !value.trim()) return null;
  // Try YYYY-MM-DD
  let parts = value.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
  }
  // Try DD/MM/YYYY
  parts = value.split('/');
  if (parts.length === 3 && parts[2].length === 4) {
    return new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
  }
  // Fallback
  return new Date(value);
}
function fetchAppData(filters = {}, overrideContext = null) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const context = overrideContext || getUserContext();
    if (context.isBlocked) {
      throw new Error('Your account has been blocked. Contact admin.');
    }
    const sheet = ss.getSheetByName('MOA_DATABASE');
    if (!sheet) {
      throw new Error('MOA_DATABASE sheet not found. Please create it with the required headers.');
    }
    let rows = sheet.getDataRange().getValues();
    if (rows.length < 1) {
      throw new Error('MOA_DATABASE sheet is empty. Add headers and data.');
    }
    rows.shift(); // remove header
    let moas = rows.map(row => ({
      hteid: row[0] || '',
      company: row[1] || '',
      address: row[2] || '',
      contact: row[3] || '',
      email: row[4] || '',
      industry: row[5] || '',
      effectiveDate: parseDate(row[6]),
      expiryDate: parseDate(row[7]),
      status: row[8] || '',
      college: row[9] || '',
      isDeleted: row[10] === true,
      audit: row[11] || ''
    }));
    const now = new Date();
    moas = moas.filter(m => m.effectiveDate && m.expiryDate); // Skip invalid date rows
    moas.forEach(m => {
      try {
        let category = getCategory(m.status);
        const expiry = m.expiryDate;
        if (category === 'APPROVED' && expiry < now) {
          m.status = 'No renewal done';
          category = 'EXPIRED';
        }
        const daysLeft = (expiry - now) / 86400000;
        m.isExpiring = category === 'APPROVED' && daysLeft > 0 && daysLeft <= 60;
        m.category = category;
      } catch (e) {
        m.isExpiring = false;
        m.category = 'UNKNOWN';
      }
    });
    moas = moas.filter(m => {
      if (context.role === 'Admin') return true;
      if (context.role === 'Faculty') return !m.isDeleted && m.category !== 'EXPIRED';
      return m.category === 'APPROVED' && !m.isDeleted;
    });
    // Apply filters
    if (filters.college) moas = moas.filter(m => m.college === filters.college);
    if (filters.from) {
      const fromDate = new Date(filters.from);
      moas = moas.filter(m => m.effectiveDate >= fromDate);
    }
    if (filters.to) {
      const toDate = new Date(filters.to);
      moas = moas.filter(m => m.effectiveDate <= toDate);
    }
    const stats = {
      active: moas.filter(m => m.category === 'APPROVED' && !m.isExpiring).length,
      processing: moas.filter(m => m.category === 'PROCESSING').length,
      expiring: moas.filter(m => m.isExpiring).length,
      expired: moas.filter(m => m.category === 'EXPIRED').length
    };
    return { moas: moas.map(m => ({
      ...m,
      effectiveDate: Utilities.formatDate(m.effectiveDate, Session.getScriptTimeZone(), 'yyyy-MM-dd'),
      expiryDate: Utilities.formatDate(m.expiryDate, Session.getScriptTimeZone(), 'yyyy-MM-dd')
    })), user: context, stats };
  } catch (e) {
    Logger.log('Error in fetchAppData: ' + e.message);
    return { moas: [], user: { role: 'Unknown' }, stats: {active:0,processing:0,expiring:0,expired:0}, error: e.message };
  }
}
function addMOA(data) {
  const context = getUserContext();
  if (context.role !== 'Admin' && !(context.role === 'Faculty' && context.canMaintainMOA)) {
    throw new Error('Unauthorized');
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('MOA_DATABASE');
	const hteid = `HTE${sheet.getLastRow()}`;
  sheet.appendRow([
    hteid, data.company, data.address, data.contact, data.email, data.industry,
    data.effectiveDate, data.expiryDate, data.status, data.college, false, ''
  ]);
  logAudit(hteid, 'insert');
  return hteid;
}
function updateMOA(data) {
  const context = getUserContext();
  if (context.role !== 'Admin' && !(context.role === 'Faculty' && context.canMaintainMOA)) {
    throw new Error('Unauthorized');
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('MOA_DATABASE');
  const rows = sheet.getDataRange().getValues();
  const rowIndex = rows.findIndex(r => r[0] === data.hteid);
  if (rowIndex === -1) throw new Error('MOA not found');
  sheet.getRange(rowIndex + 1, 1, 1, 12).setValues([[
    data.hteid, data.company, data.address, data.contact, data.email, data.industry,
    data.effectiveDate, data.expiryDate, data.status, data.college, rows[rowIndex][10], rows[rowIndex][11]
  ]]);
  logAudit(data.hteid, 'edit');
}
function softDeleteMOA(hteid) {
  const context = getUserContext();
  if (context.role !== 'Admin' && !(context.role === 'Faculty' && context.canMaintainMOA)) {
    throw new Error('Unauthorized');
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('MOA_DATABASE');
  const rows = sheet.getDataRange().getValues();
  const rowIndex = rows.findIndex(r => r[0] === hteid);
  if (rowIndex === -1) throw new Error('MOA not found');
  sheet.getRange(rowIndex + 1, 11).setValue(true);
  logAudit(hteid, 'delete');
}
function recoverMOA(hteid) {
  const context = getUserContext();
  if (context.role !== 'Admin') {
    throw new Error('Unauthorized');
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('MOA_DATABASE');
  const rows = sheet.getDataRange().getValues();
  const rowIndex = rows.findIndex(r => r[0] === hteid);
  if (rowIndex === -1) throw new Error('MOA not found');
  sheet.getRange(rowIndex + 1, 11).setValue(false);
  logAudit(hteid, 'recover');
}
function logAudit(hteid, operation) {
  const user = getUserContext().email;
  const timestamp = new Date().toISOString();
	const entry = `${user} performed ${operation} on ${timestamp}`;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('MOA_DATABASE');
  const rows = sheet.getDataRange().getValues();
  const rowIndex = rows.findIndex(r => r[0] === hteid);
  if (rowIndex === -1) return;
  const currentAudit = rows[rowIndex][11] || '';
	const newAudit = currentAudit ? `${currentAudit}\n${entry}` : entry;
  sheet.getRange(rowIndex + 1, 12).setValue(newAudit);
  // Optional: Log to 'audit log' sheet if it exists
  const auditSheet = ss.getSheetByName('audit log');
  if (auditSheet) {
    auditSheet.appendRow([timestamp, user, operation, hteid]);
  }
}
function fetchUsers() {
  const context = getUserContext();
  if (context.role !== 'Admin') throw new Error('Unauthorized');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('USERS');
  let rows = sheet.getDataRange().getValues();
  rows.shift();
  return rows.map(row => ({
    email: row[0],
    role: row[1],
    isBlocked: row[2],
    canMaintainMOA: row[3]
  }));
}
function addUser(data) {
  const context = getUserContext();
  if (context.role !== 'Admin') throw new Error('Unauthorized');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('USERS');
  const hashedPassword = data.password ? hashPassword(data.password) : '';
  sheet.appendRow([data.email, data.role, data.isBlocked, data.canMaintainMOA, hashedPassword]);
}
function updateUser(data) {
  const context = getUserContext();
  if (context.role !== 'Admin') throw new Error('Unauthorized');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('USERS');
  const rows = sheet.getDataRange().getValues();
  const rowIndex = rows.findIndex(r => r[0] === data.email);
  if (rowIndex === -1) throw new Error('User not found');
  const hashedPassword = data.password ? hashPassword(data.password) : rows[rowIndex][4];
  sheet.getRange(rowIndex + 1, 1, 1, 5).setValues([[data.email, data.role, data.isBlocked, data.canMaintainMOA, hashedPassword]]);
}
function deleteUser(email) {
  const context = getUserContext();
  if (context.role !== 'Admin') throw new Error('Unauthorized');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('USERS');
  const rows = sheet.getDataRange().getValues();
  const rowIndex = rows.findIndex(r => r[0] === email);
  if (rowIndex === -1) throw new Error('User not found');
  sheet.deleteRow(rowIndex + 1);
}
/**
 * Export current sheet data into JSON for migration.
 * Useful when migrating from Sheets to Firestore.
 */
function exportMigrationData() {
	const ss = SpreadsheetApp.getActiveSpreadsheet();
	const usersSheet = ss.getSheetByName('USERS');
	const moasSheet = ss.getSheetByName('MOA_DATABASE');

	const users = [];
	if (usersSheet) {
		const rows = usersSheet.getDataRange().getValues();
		rows.shift();
		rows.forEach(r => {
			users.push({
				email: r[0],
				role: r[1],
				isBlocked: r[2],
				canMaintainMOA: r[3],
				passwordHash: r[4]
			});
		});
	}

	const moas = [];
	if (moasSheet) {
		const rows = moasSheet.getDataRange().getValues();
		const headers = rows.shift();
		rows.forEach(r => {
			moas.push({
				hteid: r[0],
				company: r[1],
				address: r[2],
				contact: r[3],
				email: r[4],
				industry: r[5],
				effectiveDate: r[6],
				expiryDate: r[7],
				status: r[8],
				college: r[9],
				isDeleted: r[10] === true,
				audit: r[11]
			});
		});
	}

	return { users, moas };
}