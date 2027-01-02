// The workspace page: map, drawing and editing tools, and the conversation with the analyst.
// Places are the record; cards are views of them. The analyst sees a compact project summary each turn.
// This file is the entry: the page's parts (js/ws/) and the order they start in. Each part's code that runs on
// load is in its init function, called here in the order the single file ran it (work package R, step 5).
import { initSettings, initReference } from "./ws/state.js";
import { initMap, initKey } from "./ws/map.js";
import { initProjects } from "./ws/projects.js";
import { initWorkingSet } from "./ws/workingset.js";
import { initPlaces } from "./ws/places.js";
import { initHost } from "./ws/host.js";
import { initSiteFile } from "./ws/sitefile.js";
import { initFigures } from "./ws/figureentry.js";
import { initServicePanel } from "./ws/servicepanel.js";
import { initChat } from "./ws/chat.js";
import { initTypeahead } from "./ws/typeahead.js";
import { initFind } from "./ws/find.js";
import { initLocate } from "./ws/locate.js";
import { initSheet } from "./ws/sheet.js";
import { initGuide } from "./ws/guide.js";
import { initVoicePrefetch } from "./ws/voiceprefetch.js";
import { initAccount } from "./ws/account.js";
import { initAccountDelete } from "./ws/accountdelete.js";
import { initAccountSync } from "./ws/accountsync.js";
import { initKeptWork } from "./ws/keptwork.js";
import { initTabs } from "./ws/tabs.js";
import { initLibrary } from "./ws/librarydrawer.js";
import { initArrive } from "./ws/arrive.js";
import { initRunCards } from "./ws/runcard.js";

initSettings();
initRunCards();
initReference();
initMap();
initProjects();
initWorkingSet();
initKey();
initPlaces();
initHost();
initSiteFile();
initServicePanel();
initFigures();
initChat();
initTypeahead();
initFind();
initLocate();
initSheet();
initGuide();
initVoicePrefetch();
initAccount();
initAccountDelete();
initAccountSync();
initKeptWork();
initTabs();
initLibrary();
initArrive();
