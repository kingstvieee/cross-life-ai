#!/usr/bin/env python3
"""B265: the control registry, transcribed from the LOCKED room-interior masters (not the simplified portal art).
Generates: docs/release/b265-locked-control-registry.json, frontend/scene-src/room-controls.js,
frontend/lib/staarwardd/room-controls.ts, frontend/lib/staarwardd/room-tools-b265.ts.
Rects are [x0,y0,x1,y1] in the master's own pixels (1672x941). status: tool | provider_required | nav."""
import json, os, sys
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T, P, N = "tool", "provider_required", "nav"
# (id, label, rect, status, world, tool, preset | needs | nav-action)
def c(i, label, rect, status, a=None, b=None, extra=None): return dict(id=i, label=label, rect=rect, status=status, world=a, tool=b, extra=extra)
ROOMS = {
 "wellbeing": ("wellbeing", "wellbeing.png", [
  c("wb.doctors", "Doctors & Specialists", [300, 335, 440, 372], T, "wellbeing", "specialist_prep"),
  c("wb.appointments", "My Appointments", [300, 372, 440, 404], T, "wellbeing", "appointment"),
  c("wb.prescriptions", "Prescriptions", [300, 406, 440, 438], T, "wellbeing", "prescription_refill"),
  c("wb.labs", "Lab & Test Results", [300, 440, 440, 470], T, "wellbeing", "lab_record"),
  c("wb.virtual", "Virtual Care", [300, 472, 440, 504], P, "wellbeing", None, "A virtual-care provider connection. None is connected."),
  c("wb.dashboard", "My Health Dashboard", [165, 570, 298, 676], T, "wellbeing", "health_dashboard"),
  c("wb.medical", "Medical Centre", [308, 570, 436, 676], T, "wellbeing", "appointment"),
  c("wb.mental", "Mental Health", [445, 570, 573, 676], T, "wellbeing", "session_prep"),
  c("wb.physio", "Physio & Recovery", [583, 570, 711, 676], T, "wellbeing", "physio_routine"),
  c("wb.nutrition", "Nutrition & Dietitians", [721, 570, 849, 676], T, "wellbeing", "meal_plan"),
  c("wb.skin", "Skin & Face Dermatology", [859, 570, 987, 676], T, "wellbeing", "skin_routine"),
  c("wb.longevity", "Longevity & Prevention", [997, 570, 1125, 676], T, "wellbeing", "prevention_checklist"),
  c("wb.dictionary", "Health Dictionary", [1135, 570, 1263, 676], T, "wellbeing", "health_dictionary"),
  c("wb.firstaid", "First Aid & Safety", [1273, 570, 1401, 676], T, "wellbeing", "first_aid"),
  c("wb.specialist", "Find a Specialist", [1411, 570, 1538, 676], T, "wellbeing", "specialist_prep"),
  c("wb.connect", "Connect & Manage", [90, 690, 345, 740], P, "wellbeing", None, "Connections to clinics, pharmacies and labs. None is connected; the tools below hold what you type yourself."),
  c("wb.appts2", "My Appointments (row)", [365, 692, 535, 738], T, "wellbeing", "appointment"),
  c("wb.mydoctor", "My Doctor (Connect)", [558, 692, 700, 738], P, "wellbeing", None, "A clinic or doctor connection. None is connected."),
  c("wb.records", "Records (Where Supported)", [705, 692, 862, 738], P, "wellbeing", None, "Health-record import from a supported provider. None is connected; Lab & Test Results holds numbers you type."),
  c("wb.rx2", "Prescriptions (row)", [886, 692, 1002, 738], T, "wellbeing", "prescription_refill"),
  c("wb.labs2", "Lab Results (row)", [1020, 692, 1162, 738], T, "wellbeing", "lab_record"),
  c("wb.therapy", "Therapy & Counselling", [1175, 692, 1390, 738], T, "wellbeing", "session_prep"),
  c("wb.advice", "Advice Centre", [1395, 692, 1585, 738], T, "wellbeing", "get_help_now", {"need": "talk"}),
  c("wb.help", "GET HELP NOW", [163, 755, 397, 820], T, "wellbeing", "get_help_now", {"need": "all"}),
  c("wb.911", "911 Emergency", [435, 758, 562, 818], T, "wellbeing", "get_help_now", {"need": "emergency"}),
  c("wb.811", "811 Health Advice (Ontario)", [612, 758, 765, 818], T, "wellbeing", "get_help_now", {"need": "health_advice"}),
  c("wb.211", "211 Community & Social Supports", [795, 758, 938, 818], T, "wellbeing", "get_help_now", {"need": "social_support"}),
  c("wb.988", "988 Suicide Crisis Support", [960, 758, 1118, 818], T, "wellbeing", "get_help_now", {"need": "crisis"}),
  c("wb.talk", "Talk to a Professional", [1180, 755, 1508, 820], T, "wellbeing", "get_help_now", {"need": "talk"}),
 ]),
 "style": ("style", "style.png", [
  c("st.closet", "My Star Closet", [55, 138, 320, 196], T, "style", "closet_add"),
  c("st.tryon", "Virtual Try-On (AR)", [55, 196, 320, 252], P, "style", None, "An AR try-on engine and body scan. None is built or connected."),
  c("st.shopper", "AI Personal Shopper", [55, 252, 320, 308], T, "style", "shopping_list"),
  c("st.looks", "Style & Look Builder", [55, 308, 320, 362], T, "style", "look_builder"),
  c("st.rsf", "RSF - Rising Staarform", [50, 362, 322, 420], P, "style", None, "The RSF product catalogue and collections. None has been supplied."),
  c("st.local", "Local Stores (Toronto)", [55, 422, 320, 478], P, "style", None, "A store directory with live stock. None is connected."),
  c("st.price", "Price Compare & Deals", [55, 478, 320, 532], T, "style", "price_compare"),
  c("st.tailor", "Tailoring & Fit Lab", [55, 532, 320, 588], T, "style", "fit_lab"),
  c("st.grooming", "Beauty & Grooming", [55, 588, 320, 642], T, "style", "grooming_plan"),
  c("st.checkout", "Shopping & Checkout", [55, 642, 320, 698], P, "style", None, "A store checkout and payment provider. None is connected; Price Compare and the shopping list work without one."),
  c("st.orders", "Orders & Tracking", [55, 698, 320, 752], T, "style", "order_track"),
  c("st.wishlist", "Wishlist & Collections", [55, 752, 320, 812], T, "style", "wishlist_add"),
  c("st.cat.mens", "Men's", [415, 665, 522, 740], T, "style", "closet_add", {"category": "top"}),
  c("st.cat.womens", "Women's", [528, 665, 636, 740], T, "style", "closet_add", {"category": "dress"}),
  c("st.cat.footwear", "Footwear", [642, 665, 750, 740], T, "style", "closet_add", {"category": "shoes"}),
  c("st.cat.accessories", "Accessories", [757, 665, 865, 740], T, "style", "wishlist_add", {"collection": "Accessories"}),
  c("st.cat.jewellery", "Jewellery", [871, 665, 978, 740], T, "style", "wishlist_add", {"collection": "Jewellery"}),
  c("st.cat.fragrance", "Fragrance", [985, 665, 1092, 740], T, "style", "wishlist_add", {"collection": "Fragrance"}),
  c("st.cat.beauty", "Beauty", [1099, 665, 1206, 740], T, "style", "grooming_plan"),
  c("st.cat.tailoring", "Tailoring", [1212, 665, 1320, 740], T, "style", "fit_lab"),
  c("st.cat.local", "Local Stores", [1326, 665, 1434, 740], P, "style", None, "A store directory with live stock. None is connected."),
  c("st.cat.rsf", "RSF", [1440, 665, 1555, 740], P, "style", None, "The RSF product catalogue. None has been supplied."),
  c("st.explorersf", "Explore RSF Collections", [1322, 535, 1572, 585], P, "style", None, "The RSF collections. None have been supplied."),
 ]),
 "creativity": ("creativity", "creativity.png", [
  c("cr.film", "Film & Animation Studio", [390, 125, 715, 310], T, "creativity", "shot_list"),
  c("cr.fashion", "Fashion & Design Studio", [1090, 135, 1390, 300], T, "creativity", "palette_forge"),
  c("cr.3d", "3D Creation Studio", [215, 295, 545, 480], T, "creativity", "model_budget"),
  c("cr.art", "Art & Image Studio", [1235, 285, 1555, 490], T, "creativity", "prompt_builder"),
  c("cr.writing", "Writing & Storytelling Studio", [340, 495, 692, 537], T, "creativity", "script_format"),
  c("cr.scripts", "Scripts", [352, 550, 420, 568], T, "creativity", "script_format"),
  c("cr.books", "Books", [352, 570, 420, 588], T, "creativity", "chapter_plan"),
  c("cr.characters", "Characters", [352, 590, 424, 608], T, "staarverse", "character_sheet"),
  c("cr.world", "Worldbuilding", [352, 610, 424, 628], T, "creativity", "world_bible"),
  c("cr.arcs", "Story Arcs", [352, 630, 424, 648], T, "creativity", "story_arcs"),
  c("cr.library", "Creative Projects Library", [1120, 495, 1442, 537], T, "creativity", "project_version"),
  c("cr.projects", "Projects", [1460, 548, 1512, 566], T, "creativity", "project_version"),
  c("cr.assets", "Assets", [1460, 570, 1512, 588], T, "creativity", "asset_register"),
  c("cr.versions", "Versions", [1460, 592, 1512, 608], T, "creativity", "project_version"),
  c("cr.collab", "Collaborators", [1460, 612, 1535, 630], T, "creativity", "project_version"),
  c("cr.renders", "Final Renders", [1460, 632, 1535, 652], T, "creativity", "project_version", {"status": "final"}),
  c("cr.aitools", "AI Creation Tools", [440, 712, 522, 792], T, "creativity", "prompt_builder"),
  c("cr.video", "Video Editing", [545, 712, 628, 792], T, "creativity", "edit_timecode"),
  c("cr.design", "Design Suite", [672, 712, 795, 792], T, "creativity", "palette_forge"),
  c("cr.music", "Music Production", [825, 712, 952, 805], N, None, None, "world:staarsonic"),
  c("cr.vfx", "VFX / Animation", [985, 712, 1100, 792], T, "creativity", "vfx_breakdown"),
  c("cr.aigen", "AI Generation (Image, Video, 3D)", [1120, 712, 1248, 805], T, "creativity", "prompt_builder"),
  c("cr.assetmgr", "Asset Manager", [1275, 712, 1388, 792], T, "creativity", "asset_register"),
 ]),
 "events": ("events", "events.png", [
  c("ev.tickets", "Events & Tickets", [1388, 215, 1650, 290], T, "events", "ticket_budget"),
  c("ev.community", "Community Events & Meetups", [1388, 288, 1650, 362], T, "events", "group_plan"),
  c("ev.volunteer", "Volunteering & Give Back", [1388, 365, 1650, 438], T, "events", "volunteer_log"),
  c("ev.mentor", "Mentorship & Career Support", [1388, 440, 1650, 512], T, "events", "mentorship_plan"),
  c("ev.lgbtq", "LGBTQ+ Spaces & Resources", [1388, 512, 1650, 585], P, "events", None, "A vetted directory of spaces and resources. None has been supplied, and this room will not guess at one."),
  c("ev.culture", "Culture & Festivals", [1388, 586, 1650, 658], T, "events", "plan_around"),
  c("ev.local", "Local Organizations & City Programs", [1388, 658, 1650, 728], P, "events", None, "A vetted directory of organizations and city programs. None has been supplied."),
  c("ev.friends", "Friends & Interest Groups", [1388, 698, 1650, 772], T, "events", "group_plan"),
  c("ev.map.brampton", "Brampton", [480, 660, 650, 702], T, "events", "gta_trip", {"from": "toronto_downtown", "to": "brampton"}),
  c("ev.map.mississauga", "Mississauga", [480, 768, 660, 812], T, "events", "gta_trip", {"from": "toronto_downtown", "to": "mississauga"}),
  c("ev.map.scarborough", "Scarborough", [1068, 652, 1250, 698], T, "events", "gta_trip", {"from": "toronto_downtown", "to": "scarborough"}),
  c("ev.map.yorkdale", "Yorkdale", [1058, 770, 1205, 816], T, "events", "gta_trip", {"from": "toronto_downtown", "to": "yorkdale"}),
  c("ev.map.downtown", "Toronto (Downtown)", [755, 752, 945, 805], T, "events", "gta_trip", {"from": "toronto_downtown", "to": "scotiabank_arena"}),
 ]),
 "relationships": ("relationships", "love.png", [
  c("lv.dating", "Dating & Connections", [1275, 398, 1500, 436], P, "relationships", None, "A dating-service connection. None is connected, and nothing here contacts anyone."),
  c("lv.games", "Games & Play", [1275, 452, 1500, 490], T, "relationships", "conversation_deck"),
  c("lv.advice", "Relationship Advice", [1275, 505, 1500, 545], T, "relationships", "relationship_reflect"),
  c("lv.dates", "Date Nights & Events", [1275, 560, 1500, 600], T, "relationships", "date_night_plan"),
  c("lv.couples", "Meet Other Couples", [1275, 615, 1500, 655], T, "events", "group_plan", {"name": "Couples night"}),
  c("lv.vip", "VIP Exclusive", [1275, 665, 1500, 705], P, "relationships", None, "A VIP programme specification. None has been supplied."),
 ]),
 "relationships-singles": ("singles", "love-singles.png", [
  c("sg.dating", "Dating Apps & Connections", [1380, 250, 1655, 312], P, "singles", None, "A dating-service connection. None is connected, and nothing here contacts anyone."),
  c("sg.night", "Nightlife & Events", [1380, 330, 1655, 392], T, "singles", "night_plan"),
  c("sg.solo", "Solo Experiences & Activities", [1380, 402, 1655, 466], T, "singles", "solo_plan"),
  c("sg.trivia", "Games & Trivia", [1380, 482, 1655, 538], T, "singles", "trivia"),
  c("sg.talk", "Advice & Real Talk", [1380, 550, 1655, 616], T, "singles", "relationship_reflect"),
  c("sg.vip", "VIP Exclusive", [1380, 625, 1655, 697], P, "singles", None, "A VIP programme specification. None has been supplied."),
 ]),
 "staarverse": ("staarverse", "staarverse.png", [
  c("sv.milo", "Milo's Adventures", [172, 222, 388, 298], T, "staarverse", "episode_plan"),
  c("sv.action", "Action & Adventure", [112, 452, 328, 532], T, "staarverse", "quest_outline"),
  c("sv.multi", "Multiplayer Arena", [168, 698, 418, 778], T, "staarverse", "match_setup"),
  c("sv.racing", "Racing Universe", [1322, 222, 1528, 308], T, "staarverse", "race_setup"),
  c("sv.lab", "Game Creator Lab", [1378, 452, 1612, 532], T, "staarverse", "level_plan"),
  c("sv.library", "Games Library", [1232, 722, 1462, 802], T, "staarverse", "game_backlog"),
 ]),
 "staarsonic": ("staarsonic", "staarsonic.png", [
  c("so.vocal", "Vocal Studio", [108, 225, 392, 288], T, "staarsonic", "vocal_session"),
  c("so.beat", "Beat Lab", [88, 428, 382, 488], T, "staarsonic", "beat_grid"),
  c("so.library", "Music Library", [72, 668, 382, 728], T, "staarsonic", "playlist_builder"),
  c("so.mix", "Mix & Master", [1298, 225, 1562, 288], T, "staarsonic", "mix_check"),
  c("so.video", "Music Video Suite", [1298, 428, 1592, 492], T, "staarsonic", "shot_list"),
  c("so.live", "Live Performance", [1328, 668, 1592, 732], T, "staarsonic", "live_setlist"),
  c("so.tab.home", "Home", [245, 825, 365, 925], N, None, None, "world:hub"),
  c("so.tab.create", "Create", [435, 825, 572, 925], T, "staarsonic", "song_structure"),
  c("so.tab.record", "Record", [610, 825, 748, 925], T, "staarsonic", "vocal_session"),
  c("so.tab.mix", "Mix", [770, 825, 922, 925], T, "staarsonic", "mix_check"),
  c("so.tab.video", "Video", [925, 825, 1077, 925], T, "staarsonic", "shot_list"),
  c("so.tab.live", "Live", [1085, 825, 1237, 925], T, "staarsonic", "live_setlist"),
  c("so.tab.ai", "AI Tools", [1245, 825, 1388, 925], P, "staarsonic", None, "An AI music-generation provider. None is connected."),
 ]),
}
# field specs for the 56 new tools: key:label:kind[:opts|cols]. kinds: text number choice datetime lines tags flag map bits
F = {
 "wellbeing.get_help_now": ["need~Who do you need?~choice~all|talk|emergency|health_advice|social_support|crisis|mental_health_info|youth"],
 "wellbeing.appointment": ["title~Title~text", "with~With~text", "start~Starts~datetime", "minutes~Minutes~number", "kind~Kind~choice~family_doctor|specialist|dental|physio|therapy|lab|other"],
 "wellbeing.prescription_refill": ["name~Medication~text", "quantity~Quantity you have~number", "per_day~Taken per day~number", "started~Started (YYYY-MM-DD)~text", "buffer_days~Refill this many days early~number"],
 "wellbeing.lab_record": ["test~Test~text", "value~Your value~number", "unit~Unit~text", "date~Date (YYYY-MM-DD)~text", "ref_low~Range low (from your report)~number", "ref_high~Range high (from your report)~number"],
 "wellbeing.health_dictionary": ["term~Term~text"],
 "wellbeing.first_aid": ["situation~Situation~choice~severe_bleeding|minor_burn|nosebleed|choking_adult|sprain|fainting|allergic_reaction|heat_exhaustion"],
 "wellbeing.specialist_prep": ["specialty~Specialty~text", "reason~Reason~text", "has_referral~Have a referral?~flag", "urgent~Is it urgent?~flag"],
 "wellbeing.prevention_checklist": ["items~One per line: check | last done YYYY-MM-DD | every N months~lines~name|last|every_months#"],
 "wellbeing.physio_routine": ["area~Area~choice~neck|shoulder|back|hip|knee|ankle", "minutes~Minutes~number", "pain~Pain now (0-10)~number"],
 "wellbeing.meal_plan": ["days~Days~number", "budget_cad_per_day~Budget per day (CAD)~number", "avoid~Avoid (comma-separated: meat, fish, dairy, gluten, nuts, egg, soy, animal_products)~tags"],
 "wellbeing.skin_routine": ["skin_type~Skin type~choice~dry|oily|combination|sensitive|normal"],
 "wellbeing.session_prep": ["topics~Topics (comma-separated)~tags", "kind~Kind~text", "unsafe~I am worried about my safety~flag"],
 "wellbeing.health_dashboard": [],
 "style.look_builder": ["formality~Formality 1-5~number", "palette~Palette~choice~subtle|bold"],
 "style.fit_lab": ["garment~Garment~choice~shirt|jacket|trousers", "fit~Fit~choice~slim|regular|relaxed", "chest_cm~Chest (cm)~number", "waist_cm~Waist (cm)~number", "inseam_cm~Inseam (cm)~number"],
 "style.price_compare": ["item~Item~text", "tax_percent~Tax %~number", "offers~One per line: store | price | shipping~lines~store|price#|shipping#"],
 "style.wishlist_add": ["collection~Collection~text", "item~Item~text", "target_price~Target price (CAD)~number", "seen_price~Price seen (CAD)~number"],
 "style.order_track": ["order_id~Order number~text", "store~Store~text", "ordered~Ordered (YYYY-MM-DD)~text", "promised_days~Promised days~number", "status~Status~choice~ordered|shipped|delivered|returned", "return_window_days~Return window days~number"],
 "style.shopping_list": ["budget_cad~Budget (CAD)~number"],
 "style.grooming_plan": ["services~One per line: service | last YYYY-MM-DD | every N weeks~lines~name|last|every_weeks#"],
 "events.ticket_budget": ["event~Event~text", "tickets~Tickets~number", "face_price~Face price each (CAD)~number", "fee_percent~Fees %~number", "tax_percent~Tax %~number", "budget~Budget (CAD)~number", "people~Split between (comma-separated)~tags"],
 "events.gta_trip": ["from~From~choice~toronto_downtown|brampton|mississauga|scarborough|yorkdale|scotiabank_arena", "to~To~choice~toronto_downtown|brampton|mississauga|scarborough|yorkdale|scotiabank_arena", "depart~Leave at~datetime", "mode~Mode~choice~drive|transit"],
 "events.volunteer_log": ["org~Organization~text", "date~Date (YYYY-MM-DD)~text", "hours~Hours~number", "cause~Cause~text"],
 "events.mentorship_plan": ["goal~Goal~text", "mentor_role~Mentor's role~text", "start~First meeting (YYYY-MM-DD)~text", "cadence_weeks~Every N weeks~number"],
 "events.group_plan": ["name~Group name~text", "members~Members (comma-separated)~tags", "start~First meetup (YYYY-MM-DD)~text", "every_weeks~Every N weeks~number", "meetups~Meetups~number", "activities~Activities (comma-separated)~tags"],
 "relationships.conversation_deck": ["depth~Depth~choice~light|medium|deep", "count~Questions~number", "round~Round~number"],
 "relationships.date_night_plan": ["budget_cad~Budget (CAD)~number", "start~Starts~datetime", "mood~Mood~choice~cosy|adventurous|fancy|low_key"],
 "relationships.relationship_reflect": ["topic~Topic~choice~communication|time|trust|conflict|intimacy|money|dating|boundaries", "situation~What is happening~text", "feeling~How you feel~text", "unsafe~I am afraid of someone~flag"],
 "singles.night_plan": ["venue~Venue~text", "start~Starts~datetime", "end~Ends~datetime", "budget_cad~Spend cap (CAD)~number", "drink_limit~Drink limit~number", "ride_home~Ride home~choice~taxi|rideshare|transit|friend|walk"],
 "singles.trivia": ["count~Questions~number", "round~Round~number"],
 "singles.solo_plan": ["hours~Hours free~number", "budget_cad~Budget (CAD)~number", "energy~Energy 1-5~number"],
 "singles.relationship_reflect": ["topic~Topic~choice~communication|time|trust|conflict|intimacy|money|dating|boundaries", "situation~What is happening~text", "feeling~How you feel~text", "unsafe~I am afraid of someone~flag"],
 "singles.conversation_deck": ["depth~Depth~choice~light|medium|deep", "count~Questions~number", "round~Round~number"],
 "creativity.shot_list": ["title~Title~text", "shots~One per line: description | seconds | type~lines~description|seconds#|type"],
 "creativity.palette_forge": ["base~Base colour (#RRGGBB)~text", "scheme~Scheme~choice~analogous|complementary|triad|monochrome"],
 "creativity.model_budget": ["target~Target~choice~mobile|web|film", "triangles~Triangles~number", "texture_px~Texture size (px)~number", "textures~Texture count~number"],
 "creativity.prompt_builder": ["subject~Subject~text", "style~Style~text", "lighting~Lighting~text", "lens~Lens~text", "palette~Palette~text", "mood~Mood~text", "aspect~Aspect~choice~16:9|9:16|1:1|4:5|21:9", "avoid~Avoid~text"],
 "creativity.script_format": ["heading~Scene~text", "setting~Setting~choice~INT.|EXT.", "time~Time of day~text", "dialogue~One per line: character | line~lines~character|line"],
 "creativity.chapter_plan": ["target_words~Target words~number", "chapters~Chapters~number", "start~Start (YYYY-MM-DD)~text", "deadline~Deadline (YYYY-MM-DD)~text"],
 "creativity.world_bible": ["name~World~text", "sections~One per line: area | what is true~map"],
 "creativity.story_arcs": ["title~Title~text", "premise~Premise~text", "structure~Structure~choice~three_act|five_act|heros_journey", "pages~Pages~number"],
 "creativity.project_version": ["project~Project~text", "version~Version~text", "note~Note~text", "status~Status~choice~draft|review|final", "collaborators~Collaborators (comma-separated)~tags"],
 "creativity.asset_register": ["name~Asset~text", "kind~Kind~choice~image|video|3d|audio|font|other", "license~Licence~choice~owned|licensed|ai_generated|unknown", "source~Source~text"],
 "creativity.edit_timecode": ["fps~Frame rate~choice~24|25|30", "clips~One per line: clip | in | out (HH:MM:SS:FF)~lines~name|in|out"],
 "creativity.vfx_breakdown": ["shots~One per line: shot | elements | complexity 1-5~lines~name|elements#|complexity#"],
 "staarverse.quest_outline": ["title~Campaign~text", "missions~Missions~number", "start_difficulty~Start difficulty 1-10~number", "end_difficulty~End difficulty 1-10~number"],
 "staarverse.match_setup": ["players~One per line: name | rating~lines~name|rating#", "teams~Teams~number"],
 "staarverse.race_setup": ["speed~Speed 1-10~number", "handling~Handling 1-10~number", "acceleration~Acceleration 1-10~number", "grip~Grip 1-10~number", "points~Points to spend~number"],
 "staarverse.level_plan": ["title~Level~text", "length_min~Length (minutes)~number", "curve~One per line: segment | difficulty 1-10~lines~label|difficulty#"],
 "staarverse.game_backlog": ["hours_per_week~Hours per week~number", "games~One per line: title | hours | priority 1-5~lines~title|hours#|priority#"],
 "staarsonic.vocal_session": ["minutes~Minutes~number", "goal~Goal~choice~warm_up|range|recording", "comfortable_low_midi~Comfortable low (MIDI 36-72)~number", "comfortable_high_midi~Comfortable high (MIDI 48-96)~number"],
 "staarsonic.beat_grid": ["bpm~BPM~number", "swing_percent~Swing % (50-75)~number", "steps~Steps~choice~16|8|32", "pattern~One per line: sound | 0/1 per step~bits"],
 "staarsonic.playlist_builder": ["tracks~One per line: title | bpm | energy 1-10~lines~title|bpm#|energy#"],
 "staarsonic.mix_check": ["lufs~Loudness (LUFS)~number", "true_peak_db~True peak (dBTP)~number", "platform~Platform~choice~spotify|apple_music|youtube|club"],
 "staarsonic.shot_list": ["title~Title~text", "shots~One per line: description | seconds | type~lines~description|seconds#|type"],
 "staarsonic.live_setlist": ["slot_minutes~Slot (minutes)~number", "changeover_minutes~Changeover (minutes)~number", "songs~One per line: title | minutes | energy 1-10~lines~title|minutes#|energy#"],
 "work.shift_check": ["shifts~One per line - date YYYY-MM-DD | start HH:MM | end HH:MM | title~lines~date|start|end|title"],
 "work.pay_estimate": ["hourly_cad~Hourly rate (CAD)~number", "weeks~Hours worked each week (comma-separated)~tags", "overtime_after_hours~Overtime after (hours)~number", "overtime_multiplier~Overtime multiplier~number"],
 "work.task_triage": ["tasks~One per line - task | due YYYY-MM-DD | importance 1-5~lines~name|due|importance#"],
 "work.hst_set_aside": ["amount_cad~Amount (CAD)~number", "hst_percent~HST %~number", "includes_hst~Amount already includes HST~flag"],
 "work.meeting_prep": ["title~Meeting~text", "minutes~Minutes~number", "topics~Topics (comma-separated)~tags"],
 "diggitstaar.script_draft": ["title~Title~text", "platform~Platform~choice~tiktok|reels|shorts|linkedin|youtube", "duration~Seconds~choice~15|30|45|60", "hook~Hook~text", "problem~Problem~text", "offer~Offer~text", "proof~Proof~text", "cta~Call to action~text"],
 "diggitstaar.video_quote": ["videos~Videos~number", "price_each_cad~Price each (CAD)~number", "hours_each~Hours each~number", "hourly_cost_cad~Your cost per hour (CAD)~number", "rush~Rush job~flag"],
 "diggitstaar.content_calendar": ["videos_per_week~Videos per week~number", "weeks~Weeks~number", "start~Start (YYYY-MM-DD)~text", "platforms~Platforms (comma-separated: tiktok, reels, shorts, linkedin, youtube)~tags"],
 "diggitstaar.lead_followup": ["leads~One per line - lead | stage (new, active, proposal, negotiation) | last contact YYYY-MM-DD~lines~name|stage|last_contact"],
 "diggitstaar.delivery_spec": ["platform~Platform~choice~tiktok|reels|shorts|linkedin|youtube", "aspect~Aspect~choice~9:16|1:1|4:5|16:9", "duration~Seconds~number"],
}
NAMES = {"get_help_now": "Get Help Now", "appointment": "Appointments", "prescription_refill": "Prescription Refills", "lab_record": "Lab & Test Results", "health_dictionary": "Health Dictionary", "first_aid": "First Aid & Safety", "specialist_prep": "Specialist Prep", "prevention_checklist": "Longevity & Prevention", "physio_routine": "Physio & Recovery", "meal_plan": "Nutrition Plan", "skin_routine": "Skin & Face", "session_prep": "Therapy & Counselling Prep", "shift_check": "Shift Check", "pay_estimate": "Pay Estimate (CAD)", "task_triage": "Task Triage", "hst_set_aside": "HST Calculator", "meeting_prep": "Meeting Prep", "script_draft": "Script Draft", "video_quote": "Video Quote (CAD)", "content_calendar": "Content Calendar", "lead_followup": "Lead Follow-up", "delivery_spec": "Delivery Spec", "health_dashboard": "My Health Dashboard"}
def title(t): return NAMES.get(t, t.replace("_", " ").title())
def build_ts():
    out = ["/* GENERATED by scripts/b265-control-registry.py - do not edit by hand. */",
           "import type { Field, RoomTool } from './room-tools.ts';", "",
           "const f = (s: string): Field => { const [key, label, kind, a] = s.split('~'); return { key, label, kind: kind as Field['kind'], ...(kind === 'choice' ? { options: a.split('|') } : {}), ...(kind === 'lines' ? { cols: a.split('|') } : {}) }; };",
           "const t = (id: string, name: string, specs: string[]): RoomTool => ({ id, name, detail: '', typed: true, fields: specs.map(f) });", "",
           "export const B265_TOOLS: Record<string, RoomTool[]> = {"]
    worlds = {}
    for k, specs in F.items():
        w, tool = k.split("."); worlds.setdefault(w, []).append((tool, specs))
    for w, items in worlds.items():
        out.append(f"  {w}: [")
        for tool, specs in items: out.append(f"    t({json.dumps(tool)}, {json.dumps(title(tool))}, {json.dumps(specs)}),")
        out.append("  ],")
    out.append("};"); return "\n".join(out) + "\n"
def main():
    ctl, flat, seen = {}, [], set()
    for room, (world, img, items) in ROOMS.items():
        for it in items:
            assert it["id"] not in seen, it["id"]; seen.add(it["id"])
            x0, y0, x1, y1 = it["rect"]; assert 0 <= x0 < x1 <= 1672 and 0 <= y0 < y1 <= 941, it
            if it["status"] == T:
                assert f'{it["world"]}.{it["tool"]}' in F or it["tool"] in ("breathe", "check_in", "closet_add", "plan_around", "episode_plan", "character_sheet", "song_structure", "release_plan"), it
            e = it["extra"]
            d = dict(room=room, master=img, id=it["id"], label=it["label"], rect=it["rect"], status=it["status"])
            if it["status"] == T: d.update(world=it["world"], tool=it["tool"], preset=e or {})
            elif it["status"] == P: d.update(world=it["world"], needs=e)
            else: d.update(action=e)
            flat.append(d)
            ctl.setdefault(room, []).append([3.0 if (x1-x0)*(y1-y0) >= 40000 else 2.9, *it["rect"], it["label"], "control:" + it["id"]])
    reg = {"source": "frontend/assets/images/staarwardd/locked/*.png (locked room-interior masters)", "supersedes": "docs/release/b264-painted-control-audit.json (used simplified portal artwork; wrong)",
           "statuses": {T: "backed by a backend tool with permissions, persistence and audit", P: "painted in the master; needs a third-party service, catalogue or specification that has not been supplied", N: "navigates"},
           "counts": {"controls": len(flat), **{s: sum(1 for d in flat if d["status"] == s) for s in (T, P, N)}}, "controls": flat}
    json.dump(reg, open(f"{R}/docs/release/b265-locked-control-registry.json", "w"), indent=1)
    open(f"{R}/frontend/scene-src/room-controls.js", "w").write("// GENERATED by scripts/b265-control-registry.py. Host 3 = a plane 3 m in front of the eye; rects are master pixels.\nexport const ROOM_CONTROLS = " + json.dumps(ctl, indent=1) + ";\n")
    ts = {d["id"]: {k: d[k] for k in ("room", "label", "status", "world", "tool", "preset", "needs", "action") if k in d} for d in flat}
    open(f"{R}/frontend/lib/staarwardd/room-controls.ts", "w").write("/* GENERATED by scripts/b265-control-registry.py */\nexport type RoomControl = { room: string; label: string; status: 'tool' | 'provider_required' | 'nav'; world?: string; tool?: string; preset?: Record<string, unknown>; needs?: string; action?: string };\nexport const ROOM_CONTROL_REGISTRY: Record<string, RoomControl> = " + json.dumps(ts, indent=1) + ";\n")
    open(f"{R}/frontend/lib/staarwardd/room-tools-b265.ts", "w").write(build_ts())
    print(reg["counts"], "rooms", len(ctl))
if __name__ == "__main__": main()
