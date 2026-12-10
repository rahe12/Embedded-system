const TAB_HEADERS = {
  Live_Status: ['updatedAt','masterId','stateJson'],
  Telemetry_History: ['timestamp','masterId','upperTemp','lowerTemp','mixedTemp','upperVol','lowerVol','solarIrradiance','coldSupplyTemp','sensorFlowRate','fsmState','stateJson'],
  Sensor_Readings: ['timestamp','masterId','sensor','value','unit','source'],
  Events_Log: ['timestamp','masterId','eventType','detailsJson'],
  Parameter_History: ['timestamp','masterId','parameter','value','source'],
  Home_Requests: ['createdAt','requestId','type','payloadJson','status','processedAt','masterId']
};
const LEASE_MS = 20000;

function setupSolarTwin() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Open this script from Extensions → Apps Script inside your target Google Sheet.');
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
  Object.entries(TAB_HEADERS).forEach(([name, headers]) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(headers);
    sh.setFrozenRows(1);
  });
  Logger.log('Solar Twin tabs are ready.');
}
function doGet(e) {
  const p = e.parameter || {};
  const props = PropertiesService.getScriptProperties();
  const action = p.action || 'state';
  if (action === 'state') {
    return json_({masterId: props.getProperty('MASTER_ID') || null, leaseUntil: Number(props.getProperty('LEASE_UNTIL') || 0), state: JSON.parse(props.getProperty('LIVE_STATE') || '{}'), updatedAt: props.getProperty('UPDATED_AT') || null});
  }
  if (action === 'commands') {
    const ss = spreadsheet_();
    const sh = ss.getSheetByName('Home_Requests');
    const rows = sh.getDataRange().getValues();
    const commands = [];
    for (let i=1;i<rows.length;i++) if (rows[i][4] === 'QUEUED') commands.push({id:rows[i][1],type:rows[i][2],payload:JSON.parse(rows[i][3] || '{}'),createdAt:rows[i][0]});
    return json_({commands});
  }
  return json_({error:'Unknown GET action'});
}
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const p = JSON.parse(e.postData.contents || '{}');
      const props = PropertiesService.getScriptProperties();
    const ss = spreadsheet_();
    const action = p.action;
    if (action === 'claim') {
      const current = props.getProperty('MASTER_ID');
      const lease = Number(props.getProperty('LEASE_UNTIL') || 0);
      if (current && lease > Date.now() && current !== p.masterId) return json_({error:'A different master currently holds the lease.'});
      props.setProperties({MASTER_ID:p.masterId,LEASE_UNTIL:String(Date.now()+LEASE_MS)});
      return json_({ok:true,state:JSON.parse(props.getProperty('LIVE_STATE') || '{}')});
    }
    if (action === 'release') {
      assertMaster_(props,p.masterId); props.deleteProperty('MASTER_ID'); props.setProperty('LEASE_UNTIL','0'); return json_({ok:true});
    }
    if (action === 'publish') {
      assertMaster_(props,p.masterId);
      const now = new Date().toISOString();
      const state = p.state || {};
      props.setProperties({LIVE_STATE:JSON.stringify(state),UPDATED_AT:now,LEASE_UNTIL:String(Date.now()+LEASE_MS)});
      const live = ss.getSheetByName('Live_Status');
      live.clearContents(); live.appendRow(TAB_HEADERS.Live_Status); live.appendRow([now,p.masterId,JSON.stringify(state)]);
      ss.getSheetByName('Telemetry_History').appendRow([now,p.masterId,state.upperTemp,state.lowerTemp,state.mixedTemp,state.upperVol,state.lowerVol,state.solarIrradiance,state.coldSupplyTemp,state.sensorFlowRate,state.fsmState,JSON.stringify(state)]);
      (p.events || []).forEach(ev => ss.getSheetByName('Events_Log').appendRow([now,p.masterId,ev.type || 'EVENT',JSON.stringify(ev)]));
      return json_({ok:true,updatedAt:now});
    }
    if (action === 'command') {
      const sh = ss.getSheetByName('Home_Requests');
      const id = p.commandId || Utilities.getUuid();
      sh.appendRow([new Date().toISOString(),id,p.type,JSON.stringify(p.payload || {}),'QUEUED','',props.getProperty('MASTER_ID') || '']);
      return json_({ok:true,commandId:id,status:'QUEUED'});
    }
    if (action === 'ackCommand') {
      assertMaster_(props,p.masterId);
      const sh = ss.getSheetByName('Home_Requests'); const rows = sh.getDataRange().getValues();
      for (let i=1;i<rows.length;i++) if (rows[i][1] === p.commandId) { sh.getRange(i+1,5).setValue('PROCESSED'); sh.getRange(i+1,6).setValue(new Date().toISOString()); sh.getRange(i+1,7).setValue(p.masterId); break; }
      return json_({ok:true});
    }
    return json_({error:'Unknown action'});
  } catch(err) { return json_({error:err.message}); }
  finally { try { lock.releaseLock(); } catch(_) {} }
}
function assertMaster_(props,id) {
  if (!id || props.getProperty('MASTER_ID') !== id || Number(props.getProperty('LEASE_UNTIL') || 0) < Date.now()) throw new Error('Master lease expired or invalid.');
}
function spreadsheet_() { const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID'); if (!id) throw new Error('Run setupSolarTwin from the bound spreadsheet first.'); return SpreadsheetApp.openById(id); }
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
