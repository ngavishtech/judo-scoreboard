//////////////
// PREFETCH //
//////////////
let master_timer_ms = 200

/////////////////
// FIGHT RULES //
/////////////////

let fight_rules = {
    // fight time
    total_fight_time: 4 * 60 * 1000,
    // osaekomi times
    osaekomi_warn_unassigned: 2 * 1000,
    osaekomi_yuko_time: 5 * 1000,
    osaekomi_wazari_time: 10 * 1000,
    osaekomi_ippon_time: 20 * 1000,
    osaekomi_max_time: 20 * 1000,
    // stopping clock
    stop_clock_on_ippon: 1,
    stop_clock_on_wazari: 2,
    stop_clock_on_yuko: 99,
    stop_clock_on_shido: 3,
    stop_osaekomi_on_ippon: 1,
    stop_osaekomi_on_wazari: 2,
    stop_osaekomi_on_yuko: 99,
    count_wazaris_towards_ippon: 2,
    max_gs_time: 20 * 60 * 1000,
    // sound
    osaekomi_error_sound_frequency_ms: 1000,
    error_sound_volume: 0.5,
    win_sound_volume: 1,
    // keys
    enable_reset_by_enter: true
}

/////////////////
// FIGHT STATE //
/////////////////

function get_initial_fight_state() {
    console.assert(fight_rules.total_fight_time % master_timer_ms === 0, "Total fight time invalid")
    if (fight_rules.osaekomi_warn_unassigned != null) {
        console.assert(fight_rules.osaekomi_warn_unassigned % master_timer_ms === 0, "Osaekomi warn time invalid")
    }
    if (fight_rules.osaekomi_wazari_time != null) {
        console.assert(fight_rules.osaekomi_wazari_time % master_timer_ms === 0, "Osaekomi wazari time invalid")
    }
    if (fight_rules.osaekomi_ippon_time != null) {
        console.assert(fight_rules.osaekomi_ippon_time % master_timer_ms === 0, "Osaekomi ippon time invalid")
    }
    if (fight_rules.osaekomi_max_time != null) {
        console.assert(fight_rules.osaekomi_max_time % master_timer_ms === 0, "Osaekomi max time invalid")
    }


    let points = {
        0: {
            'ippon': 0,
            'wazari': 0,
            'yuko': 0,
            'shido': 0
        },
        1: {
            'ippon': 0,
            'wazari': 0,
            'yuko': 0,
            'shido': 0
        }
    }
    return {
        fight_started: false,
        // clock
        central_clock_running: false,
        central_clock_ms: fight_rules.total_fight_time,
        // points
        points: JSON.parse(JSON.stringify(points)),
        // osaekomi
        osaekomi_ms: 0,
        osaekomi_running: false,
        osaekomi_holder: -1,
        osaekomi_paused: false,
        // golden score
        is_golden_score: false,
        // timeline
        fight_duration_ms: fight_rules.total_fight_time,
        events: [],
        next_event_id: 0,
        // records of the current osaekomi, they move with tori
        osaekomi_event_id: null,
        toketa_event_id: null
    }
}
let fight_state = get_initial_fight_state()

/////////////////
// FIGHT LOGIC //
/////////////////

/**
 * Performs all necessary updates after a single time step
 */
function master_timer_tick() {
    if (fight_state.central_clock_running) {
        if (fight_state.is_golden_score) {
            fight_state.central_clock_ms += master_timer_ms
            if (fight_state.central_clock_ms >= fight_rules.max_gs_time && !fight_state.osaekomi_running) {
                fight_state.central_clock_running = false
                ring_bell()
                matte()
            }
            if (fight_state.central_clock_ms > fight_rules.max_gs_time) {
                fight_state.central_clock_ms = fight_rules.max_gs_time
            }
        } else {
            fight_state.central_clock_ms -= master_timer_ms
            if (fight_state.central_clock_ms <= 0 && !fight_state.osaekomi_running) {
                fight_state.central_clock_running = false
                ring_bell()
            }
            if (fight_state.central_clock_ms < 0) {
                fight_state.central_clock_ms = 0
            }
        }
    }
    if (fight_state.osaekomi_running) {
        fight_state.osaekomi_ms += master_timer_ms

        if (fight_state.osaekomi_holder !== -1) {
            if (
                fight_rules.osaekomi_yuko_time != null &&
                fight_state.osaekomi_ms === fight_rules.osaekomi_yuko_time
            ) {
                add_point(fight_state.osaekomi_holder, 'yuko')
            }

            if (
                fight_rules.osaekomi_wazari_time != null &&
                fight_state.osaekomi_ms === fight_rules.osaekomi_wazari_time
            ) {
                remove_point(fight_state.osaekomi_holder, 'yuko')
                add_point(fight_state.osaekomi_holder, 'wazari')
            }

            if (
                fight_rules.osaekomi_ippon_time != null &&
                fight_state.osaekomi_ms === fight_rules.osaekomi_ippon_time
            ) {
                remove_point(fight_state.osaekomi_holder, 'wazari')
                add_point(fight_state.osaekomi_holder, 'ippon')
            }
        }

        if (
            fight_rules.osaekomi_max_time != null &&
            fight_state.osaekomi_ms === fight_rules.osaekomi_max_time
        ) {
            fight_state.osaekomi_running = false
        }

        if (
            fight_rules.osaekomi_max_time != null &&
            fight_state.osaekomi_ms > fight_rules.osaekomi_max_time
        ) {
            fight_state.osaekomi_ms = fight_rules.osaekomi_max_time
        }
    }
}

/**
 * Adds point and stops if winner
 * - time: when the point is shown on the timeline, defaults to the current clock
 */
function add_point(fighter, point_name, time = get_timeline_time()) {
    const n_ippons_before = get_n_ippons(fighter)
    const n_wazaris_before = fight_state.points[fighter]['wazari']
    const n_yukos_before = fight_state.points[fighter]['yuko']
    const n_shidos_before = fight_state.points[fighter]['shido']

    fight_state.points[fighter][point_name] += 1
    // ippon cannot be scored twice, so it is recorded once
    if (point_name !== 'ippon' || get_timeline_records(fighter, 'ippon').length === 0) {
        add_timeline_event(fighter, point_name, time)
    }

    // ippon stop?
    const n_ippons = get_n_ippons(fighter)
    const ippon_stop =
        n_ippons_before !== n_ippons &&
        fight_rules.stop_clock_on_ippon != null &&
        n_ippons % fight_rules.stop_clock_on_ippon === 0

    // wazari stop?
    const n_wazaris = fight_state.points[fighter]['wazari']
    const wazari_stop =
        (!fight_state.osaekomi_running && n_wazaris_before !== n_wazaris &&
            fight_rules.stop_clock_on_wazari != null &&
            n_wazaris % fight_rules.stop_clock_on_wazari === 0) ||
        (fight_state.is_golden_score && n_wazaris_before !== n_wazaris)

    // yuko stop?
    const n_yukos = fight_state.points[fighter]['yuko']
    const yuko_stop =
        (!fight_state.osaekomi_running &&
            n_yukos_before !== n_yukos &&
            fight_rules.stop_clock_on_yuko != null &&
            n_yukos % fight_rules.stop_clock_on_yuko === 0) ||
        (fight_state.is_golden_score && n_yukos_before !== n_yukos)

    // shido stop?
    const n_shidos = fight_state.points[fighter]['shido']
    const shido_stop =
        n_shidos_before !== n_shidos &&
        fight_rules.stop_clock_on_shido != null &&
        n_shidos % fight_rules.stop_clock_on_shido === 0

    if (ippon_stop || wazari_stop) {
        fight_state.points[fighter]['wazari'] = n_wazaris === 1 ? 1 : 0
        fight_state.points[fighter]['ippon'] = (n_wazaris !== 1) || (n_ippons >= 1) ? 1 : 0
        ring_bell()
        matte()
    } else if (shido_stop) {
        fight_state.points[1 - fighter]['ippon'] = 1
        ring_bell()
        matte()
    } else if (yuko_stop) {
        ring_bell()
        matte()
    }

    // ippon osaekomi stop?
    const ippon_osaekomi_stop =
        n_ippons_before !== n_ippons &&
        fight_rules.stop_osaekomi_on_ippon != null &&
        n_ippons % fight_rules.stop_osaekomi_on_ippon === 0

    // wazari osaekomi stop?
    const wazari_osaekomi_stop =
        n_wazaris_before !== n_wazaris &&
        fight_rules.stop_osaekomi_on_wazari != null &&
        n_wazaris % fight_rules.stop_osaekomi_on_wazari === 0

    // yuko osaekomi stop?
    const yuko_osaekomi_stop =
        n_yukos_before !== n_yukos &&
        fight_rules.stop_osaekomi_on_yuko != null &&
        n_yukos % fight_rules.stop_osaekomi_on_yuko === 0

    if (ippon_osaekomi_stop || wazari_osaekomi_stop || yuko_osaekomi_stop) {
        fight_state.osaekomi_running = false
    }

}
function get_n_ippons(fighter) {
    let n_ippons = fight_state.points[fighter]['ippon']
    if (fight_rules.count_wazaris_towards_ippon != null) {
        n_ippons += Math.floor(fight_state.points[fighter]['wazari'] / fight_rules.count_wazaris_towards_ippon)
    }
    return n_ippons
}

/**
 * Removes a point together with its timeline record, returns that record (if there was one)
 * - record: which record to remove, defaults to the last one of this kind
 */
function remove_point(fighter, point_name, record) {
    const points = fight_state.points[fighter]
    const was_hansoku = is_hansoku(fighter)

    let removed = record ?? get_timeline_records(fighter, point_name).pop()
    // an ippon made of wazaris has no record of its own, remove the wazari which completed it
    if (removed === undefined && point_name === 'ippon' && is_wazari_ippon(fighter)) {
        removed = get_timeline_records(fighter, 'wazari').pop()
    }
    fight_state.events = fight_state.events.filter((e) => e !== removed)

    if (removed !== undefined && (removed.type === 'wazari' || removed.type === 'ippon')) {
        // wazari and ippon depend on each other, so derive both from the remaining records
        const n_wazaris = get_timeline_records(fighter, 'wazari').length
        const wazaris_per_ippon = fight_rules.count_wazaris_towards_ippon
        points['wazari'] = wazaris_per_ippon != null ? n_wazaris % wazaris_per_ippon : n_wazaris
        points['ippon'] = has_ippon(fighter) ? 1 : 0
    } else {
        points[point_name] = Math.max(points[point_name] - 1, 0)
    }

    // taking back the deciding shido also takes back the ippon of the opponent
    if (was_hansoku && !is_hansoku(fighter)) {
        fight_state.points[1 - fighter]['ippon'] = has_ippon(1 - fighter) ? 1 : 0
    }
    return removed
}

function is_hansoku(fighter) {
    return fight_rules.stop_clock_on_shido != null &&
        fight_state.points[fighter]['shido'] >= fight_rules.stop_clock_on_shido
}

function is_wazari_ippon(fighter) {
    return fight_rules.count_wazaris_towards_ippon != null &&
        get_timeline_records(fighter, 'wazari').length >= fight_rules.count_wazaris_towards_ippon
}

function has_ippon(fighter) {
    return get_timeline_records(fighter, 'ippon').length > 0 || is_wazari_ippon(fighter) || is_hansoku(1 - fighter)
}

function hajime() {
    fight_state.central_clock_running = true
    fight_state.fight_started = true
}
function matte() {
    fight_state.central_clock_running = false
    fight_state.osaekomi_running = false
    fight_state.osaekomi_paused = false
}
function reset_all() {
    fight_state = get_initial_fight_state()
}
function osaekomi() {
    // a new osaekomi, as opposed to a continued one
    if (fight_state.osaekomi_event_id === null) {
        fight_state.osaekomi_event_id = add_timeline_event(fight_state.osaekomi_holder, 'osaekomi').id
    }
    // the osaekomi goes on, so there was no toketa
    fight_state.events = fight_state.events.filter((e) => e.id !== fight_state.toketa_event_id)
    fight_state.toketa_event_id = null

    fight_state.central_clock_running = true
    fight_state.osaekomi_running = true
    fight_state.osaekomi_paused = false
}

/**
 * Assigns osaekomi
 * - Starts if osaekomi is not yet running
 * - Removes from previous holder (if they were set)
 * - Awards points if there are any to assign
 *
 */
function osaekomi_assign(fighter, start_on_zero= true) {
    if (fight_state.osaekomi_ms === 0 && start_on_zero) {
        osaekomi()
    }

    // moved points keep their original time on the timeline
    let removed

    if (fight_state.osaekomi_holder !== -1) {
        // remove previously assigned points
        if (
            fight_rules.osaekomi_ippon_time != null &&
            fight_state.osaekomi_ms >= fight_rules.osaekomi_ippon_time
        ) {
            removed = remove_point(fight_state.osaekomi_holder, 'ippon')
        } else if (
            fight_rules.osaekomi_wazari_time != null &&
            fight_state.osaekomi_ms >= fight_rules.osaekomi_wazari_time
        ) {
            removed = remove_point(fight_state.osaekomi_holder, 'wazari')
        } else if (
            fight_rules.osaekomi_yuko_time != null &&
            fight_state.osaekomi_ms >= fight_rules.osaekomi_yuko_time
        ) {
            removed = remove_point(fight_state.osaekomi_holder, 'yuko')
        }
    }

    fight_state.osaekomi_holder = fighter

    // the osaekomi and toketa records belong to tori
    for (const id of [fight_state.osaekomi_event_id, fight_state.toketa_event_id]) {
        const record = get_timeline_event(id)
        if (record !== undefined) {
            record.fighter = fighter
        }
    }

    if (fighter !== -1) {
        if (
            fight_rules.osaekomi_ippon_time != null &&
            fight_state.osaekomi_ms >= fight_rules.osaekomi_ippon_time
        ) {
            add_point(fight_state.osaekomi_holder, 'ippon', removed)
        } else if (
            fight_rules.osaekomi_wazari_time != null &&
            fight_state.osaekomi_ms >= fight_rules.osaekomi_wazari_time
        ) {
            add_point(fight_state.osaekomi_holder, 'wazari', removed)
        } else if (
            fight_rules.osaekomi_yuko_time != null &&
            fight_state.osaekomi_ms >= fight_rules.osaekomi_yuko_time
        ) {
            add_point(fight_state.osaekomi_holder, 'yuko', removed)
        }
    }

    if (are_controllers_hidden()) {
        hide_osaekomi_assign_controllers()
    }
}
function osaekomi_pause() {
    fight_state.osaekomi_running = false
    fight_state.osaekomi_paused = true
}
function osaekomi_continue() {
    hajime()
    osaekomi()
}
function osaekomi_reset() {
    // resetting an ongoing (or paused) osaekomi is a toketa too
    if ((fight_state.osaekomi_running || fight_state.osaekomi_paused) && fight_state.toketa_event_id === null) {
        add_timeline_event(fight_state.osaekomi_holder, 'toketa')
    }
    fight_state.osaekomi_running = false
    fight_state.osaekomi_paused = false
    fight_state.osaekomi_holder = -1
    fight_state.osaekomi_ms = 0
    // an osaekomi which was never assigned to tori leaves no record
    fight_state.events = fight_state.events.filter((e) => e.fighter !== -1)
    fight_state.osaekomi_event_id = null
    fight_state.toketa_event_id = null
}

/////////////
// DISPLAY //
/////////////

let div_point_ids_warned_about = new Set()

/**
 *
 * @param {*} element The element with the tooltip
 * @param {*} text the new text to put
 */
function update_tooltip(element, text) {
    let tooltip = bootstrap.Tooltip.getInstance(element)
    if (tooltip._config.title !== text) {
        tooltip._config.title = text
        if (tooltip.tip) {
            tooltip.show()
        }
    }
}

/**
 * Update all aspects of the fight based on fight_state
 */
function update_display(){
    // total fight time reset button
    let reset = document.getElementById("total_fight_time_reset_time")
    reset.innerHTML = format_time_minutes(fight_rules.total_fight_time)

    // golden score
    let div = document.getElementById('overtime')
    if (fight_state.is_golden_score) {
        div.style.display = null
    } else {
        div.style.display = 'none'
    }

    // central clock
    div = document.getElementById('central_clock_time')
    div.innerHTML = format_time_minutes(fight_state.central_clock_ms)
    // div = document.getElementById('central_clock_time_tenths')
    // div.innerHTML = format_time_tenths(fight_state.central_clock_ms)

    // central clock buttons
    let pause_continue = document.getElementById('central_clock_pause_continue')
    let pause_continue_img = document.getElementById('central_clock_pause_continue_img')
    pause_continue_img.classList.remove('fa-play')
    pause_continue_img.classList.remove('fa-pause')
    if (fight_state.central_clock_running) {
        update_tooltip(pause_continue, 'Matte (Space)')
        pause_continue_img.classList.add('fa-pause')
        div.style.color = '#0bff18'
    } else {
        update_tooltip(pause_continue, 'Hajime (Space)')
        pause_continue_img.classList.add('fa-play')
        if (fight_state.fight_started) {
            div.style.color = 'red'
        } else {
            div.style.color = 'white'
        }

    }

    // osaekomi time
    div = document.getElementById('osaekomi_time')
    div.innerHTML = format_time_seconds(fight_state.osaekomi_ms)
    if (fight_state.osaekomi_ms === 0) {
        div.style.color = '#596369'
    } else {
        div.style.color = '#0bff18'

    }

    // reset osaekomi assign
    let div_text = document.getElementById('osaekomi_assign_text')
    let div_assign_view = document.getElementById('osaekomi_assign_view')

    // set osaekomi assign correctly
    div_text.style.display = null
    if (fight_state.osaekomi_holder === 0) {
        div_assign_view.style.backgroundColor = '#eeeeee'
        div_assign_view.style.visibility = 'visible'
    } else if (fight_state.osaekomi_holder === 1) {
        div_assign_view.style.backgroundColor = '#1515ec'
        div_assign_view.style.visibility = 'visible'
    } else {
        div_assign_view.style.visibility = 'hidden'
    }

    // highlight if forgotten
    div_text.classList.remove('osaekomi_assign_stress')
    if (
        fight_rules.osaekomi_warn_unassigned != null &&
        fight_state.osaekomi_holder === -1 &&
        fight_state.osaekomi_ms > fight_rules.osaekomi_warn_unassigned
    ) {
        show_osaekomi_assign_controllers()
        div_text.classList.add('osaekomi_assign_stress')
        if (fight_state.osaekomi_running && fight_state.osaekomi_ms % fight_rules.osaekomi_error_sound_frequency_ms === 0) {
            if (!is_view) {
                let audio = document.getElementById("audio_error")
                audio.volume = fight_rules.error_sound_volume
                audio.play()
            }
        }
    } else if (fight_state.osaekomi_holder === -1 && are_controllers_hidden()) {
        // no reminder is due anymore, e.g., after a reset
        hide_osaekomi_assign_controllers()
    }

    // osaekomi buttons
    let start_stop = document.getElementById('osaekomi_start_stop')
    let start_stop_img = document.getElementById('osaekomi_start_stop_img')
    start_stop_img.classList.remove('fa-play')
    start_stop_img.classList.remove('fa-stop')
    start_stop_img.classList.remove('fa-repeat')
    if (fight_state.osaekomi_running) {
        update_tooltip(start_stop, 'Toketa (W)')
        start_stop_img.classList.add('fa-stop')
    } else if (fight_state.osaekomi_ms === 0) {
        update_tooltip(start_stop, 'Osaekomi (W)')
        start_stop_img.classList.add('fa-play')
    } else {
        update_tooltip(start_stop, 'Reset & Osaekomi (W)')
        start_stop_img.classList.add('fa-repeat')
    }

    pause_continue = document.getElementById('osaekomi_pause_continue')
    pause_continue_img = document.getElementById('osaekomi_pause_continue_img')
    pause_continue_img.classList.remove('fa-pause')
    pause_continue_img.classList.remove('fa-play')
    if (fight_state.osaekomi_running) {
        update_tooltip(pause_continue, 'Pause')
        pause_continue_img.classList.add('fa-pause')
    } else if (fight_state.osaekomi_ms === 0) {
        update_tooltip(pause_continue, 'Continue (C)')
        pause_continue_img.classList.add('fa-play')
    } else {
        update_tooltip(pause_continue, 'Continue (C)')
        pause_continue_img.classList.add('fa-play')
    }

    reset = document.getElementById('osaekomi_reset')
    reset.classList.remove('disabled')
    if (fight_state.osaekomi_running) {
        // leave enabled
    } else if (fight_state.osaekomi_ms === 0) {
        reset.classList.add('disabled')
    } else {
        // leave enabled
    }

    // points
    let points
    let div_point_id
    let div_point
    for (let i = 0; i < 2; i++) {
        points = fight_state.points[i]
        for (const point in points) {
            div_point_id = 'point_' + i + '_' + point
            div_point = document.getElementById(div_point_id)
            if (div_point == null) {
                if (!div_point_ids_warned_about.has(div_point_id)) {
                    div_point_ids_warned_about.add(div_point_id)
                    console.warn("Point", point, "has no div tag under id", div_point_id)
                }
            } else {
                if (point === "shido") {
                    let final_img
                    if (points[point] === fight_rules.stop_clock_on_shido) {
                        final_img = 'red'
                    } else {
                        final_img = points[point] === 0 ? 'none' : points[point] === 1 ? 'yellow1' : points[point] === 2 ? 'yellow2' : 'none'
                    }
                    div_point.innerHTML = `<img class="lh-sm" id="shido_${i}_cards" src="images/shido-${final_img}.png" alt="shido-${i}-cards" style="height: 208px">`
                } else {
                    div_point.innerHTML = points[point]
                }
            }
        }
    }

    if (!is_view) {
        update_timeline()
    }
}

function format_time_seconds(milliseconds) {
    let total_seconds = Math.floor(milliseconds / 1000)
    return total_seconds < 10 ? ("0" + total_seconds.toString()) : total_seconds.toString()
}

/**
 * Returns M:SS
 * - On negative inputs, remove the sign from the output
 */
function format_time_minutes(milliseconds) {
    let seconds =  Math.floor(Math.abs(milliseconds / 1000))

    let minutes = Math.floor(seconds / 60)
    minutes = Math.abs(minutes)

    seconds = Math.abs(seconds)
    seconds = seconds % 60

    return minutes.toString() + ':' + (seconds < 10 ? '0' : '') + seconds
}

function central_clock_time_click() {
    central_clock_pause_continue()
}

function central_clock_pause_continue() {
    if (fight_state.central_clock_running) {
        matte()
    } else {
        osaekomi_reset()
        hajime()
    }
}

function osaekomi_start_stop() {
    if (fight_state.osaekomi_running) {
        osaekomi_pause()
        fight_state.toketa_event_id = add_timeline_event(fight_state.osaekomi_holder, 'toketa').id
    } else {
        osaekomi_reset()
        hajime()
        osaekomi()
    }
}

function osaekomi_pause_continue() {
    if (fight_state.osaekomi_running) {
        osaekomi_pause()
    } else {
        osaekomi_continue()
    }
}

function total_fight_time_reset_change() {
    const minutes_input = document.getElementById("total_fight_time_reset_minutes")
    const minutes = get_number_from_input(minutes_input)

    const seconds_input = document.getElementById("total_fight_time_reset_seconds")
    const seconds = get_number_from_input(seconds_input)

    fight_rules.total_fight_time = minutes * 60 * 1000 + seconds * 1000
    // button is automatically updated in function update_display
}
total_fight_time_reset_change()

function golden_score_time_set_change() {
    const minutes_input = document.getElementById("golden_score_time_set_minutes")
    const minutes = get_number_from_input(minutes_input)

    const seconds_input = document.getElementById("golden_score_time_set_seconds")
    const seconds = get_number_from_input(seconds_input)

    const ms = minutes * 60 * 1000 + seconds * 1000

    let element = document.getElementById("golden_score_time_reset_time")
    element.innerHTML = format_time_minutes(ms)

    return ms
}
golden_score_time_set_change()

function reset_for_golden_score() {
    const minutes_input = document.getElementById("golden_score_time_set_minutes")
    const minutes = get_number_from_input(minutes_input)
    const seconds_input = document.getElementById("golden_score_time_set_seconds")
    const seconds = get_number_from_input(seconds_input)

    const ms = minutes * 60 * 1000 + seconds * 1000

    matte()
    fight_state.central_clock_ms = golden_score_time_set_change()
    let element = document.getElementById("central_clock_set_time")
    element.innerHTML = format_time_minutes(ms)
    fight_state.is_golden_score = true

    return ms
}

function central_clock_set_change() {
    const minutes_input = document.getElementById("central_clock_set_minutes")
    const minutes = get_number_from_input(minutes_input)

    const seconds_input = document.getElementById("central_clock_set_seconds")
    const seconds = get_number_from_input(seconds_input)

    const ms = minutes * 60 * 1000 + seconds * 1000

    let element = document.getElementById("central_clock_set_time")
    element.innerHTML = format_time_minutes(ms)

    return ms
}
central_clock_set_change()

function central_clock_set() {
    fight_state.is_golden_score = false
    fight_state.central_clock_ms = central_clock_set_change()
    if (!fight_state.fight_started) {
        fight_state.fight_duration_ms = fight_state.central_clock_ms
    }
}

function get_number_from_input(input) {
    if (input.value === "") {
        return 0
    } else {
        return parseInt(input.value)
    }
}

/**
 * Set GS Competition
 */
function apply_competition_mode() {
    const competition_mode_input = document.getElementById("competition_mode_input")
    if (competition_mode_input.value.toString() === "true") {
        fight_rules.stop_clock_on_shido = 2
        fight_rules.stop_clock_on_wazari = 1
        fight_rules.stop_clock_on_yuko = 1
    } else {
        fight_rules.stop_clock_on_shido = 3
        fight_rules.stop_clock_on_wazari = 2
        fight_rules.stop_clock_on_yuko = 99
    }
    const max_gs_time_input = document.getElementById("max_gs_time_input")
    fight_rules.max_gs_time = get_number_from_input(max_gs_time_input) * 60 * 1000
}

/**
 * Set the osaekomi seconds to a given value
 */
function apply_osaekomi_seconds() {
    // record and remove osaekomi holder
    let osaekomi_holder = fight_state.osaekomi_holder
    osaekomi_assign(-1, false)

    const seconds_input = document.getElementById("osaekomi_seconds_input")
    const seconds = parseInt(seconds_input.value)
    fight_state.osaekomi_ms = seconds * 1000

    // set osaekomi holder again (this automatically assigns points correctly)
    osaekomi_assign(osaekomi_holder, false)
}

/**
 * Set the clock font size to a given value
 */
function apply_clock_font_size() {
    let size_input = document.getElementById("clock_font_size")
    let size_int = parseInt(size_input.value)

	let fight_clock = document.getElementById('central_clock_time')
    let osaekomi_clock = document.getElementById('osaekomi_time')

    let final_size = `${size_int}em`

	fight_clock.style.fontSize = final_size
    osaekomi_clock.style.fontSize = final_size

}


/**
 * Configure all fight rules
 */
const fight_rules_element = document.getElementById("fight_rules")
fight_rules_element.value = JSON.stringify(fight_rules, null, 2)
function set_fight_rules() {
    const fight_rules_string = fight_rules_element.value
    fight_rules = JSON.parse(fight_rules_string)
}

//////////
// KEYS //
//////////

function register_keys() {
    document.body.addEventListener("keydown", (event) => {
        let ignore = false

        // element on which the event was originally fired
        let source = event.target
        // exclude these elements
        let exclude = ['input', 'textarea']
        if (exclude.indexOf(source.tagName.toLowerCase()) !== -1) {
            // process the keypress normally
            return
        }

        if (event.code === "Space") { // space
            central_clock_time_click()
            ignore = true
        }

        // arrows keep their normal behavior on dropdowns
        if ((event.code === "ArrowUp" || event.code === "ArrowDown") && source.tagName.toLowerCase() !== 'select') {
            // a held key marks a single attack
            if (!event.repeat) {
                add_attack(event.code === "ArrowUp" ? 0 : 1)
            }
            ignore = true
        }

        if (event.code === "KeyA") { // A
            osaekomi_assign(0)
            ignore = true
        }
        if (event.code === "KeyW") { // W
            osaekomi_start_stop()
            ignore = true
        }
        if (event.code === "KeyS") { // S
            osaekomi_reset()
            ignore = true
        }
        if (event.code === "KeyD") { // D
            osaekomi_assign(1)
            ignore = true
        }
        if (event.code === "KeyC") { // C
            osaekomi_continue()
            ignore = true
        }
        if (event.code === "KeyG") { // G
            reset_for_golden_score()
            ignore = true
        }
        if (event.code === "KeyV") { // V
            show_hide_controllers()
            ignore = true
        }

        let fighter = null
        let point = null
        if (event.code === "Digit1" || event.code === "Numpad1") { // 1
            fighter = 0
            point = 'ippon'
        }
        if (event.code === "Digit2" || event.code === "Numpad2") { // 2
            fighter = 0
            point = 'wazari'
        }
        if (event.code === "Digit3" || event.code === "Numpad3") { // 3
            fighter = 0
            point = 'yuko'
        }
        if (event.code === "Digit4" || event.code === "Numpad4") { // 4
            fighter = 0
            point = 'shido'
        }
        if (event.code === "Digit5" || event.code === "Numpad5") { // 5
            fighter = 1
            point = 'ippon'
        }
        if (event.code === "Digit6" || event.code === "Numpad6") { // 6
            fighter = 1
            point = 'wazari'
        }
        if (event.code === "Digit7" || event.code === "Numpad7") { // 7
            fighter = 1
            point = 'yuko'
        }
        if (event.code === "Digit8" || event.code === "Numpad8") { // 8
            fighter = 1
            point = 'shido'
        }
        if (fighter != null) {
            if (event.shiftKey || event.ctrlKey) {
                remove_point(fighter, point)
            } else {
                add_point(fighter, point)
            }
            ignore = true
        }

        if ((event.code === "Enter" || event.code === "NumpadEnter") && fight_rules.enable_reset_by_enter) { // Enter
            reset_all()
            ignore = true
        }

        if (ignore) {
            event.preventDefault()
        }
    })
}

//////////
// BELL //
//////////

function ring_bell() {
    if (! is_view) {
        let audio = document.getElementById('audio_bell')
        audio.volume = fight_rules.win_sound_volume
        audio.play()
    }
}

////////////////////////
// VISIBILITY CONTROL //
////////////////////////
function show_hide_controllers() {
    const controllers = document.getElementsByClassName("control-visibility")
    for (const controller of controllers) {
        if (controller.style.visibility !== 'hidden') {
            controller.style.visibility = 'hidden'
        } else {
            controller.style.visibility = 'visible'
        }
    }

    // the tori selector follows the other controllers, flipping it on its own could reverse them
    if (are_controllers_hidden()) {
        hide_osaekomi_assign_controllers()
    } else {
        show_osaekomi_assign_controllers()
    }
}

function are_controllers_hidden() {
    return document.getElementById("central_clock_pause_continue").style.visibility === 'hidden'
}

function show_osaekomi_assign_controllers() {
    const osaekomi_assign_controllers = document.getElementById("osaekomi_assign_controllers")
    if (osaekomi_assign_controllers.style.visibility !== 'visible') {
        osaekomi_assign_controllers.style.visibility = 'visible'
    }
}

function hide_osaekomi_assign_controllers() {
    const osaekomi_assign_controllers = document.getElementById("osaekomi_assign_controllers")
    if (osaekomi_assign_controllers.style.visibility !== 'hidden') {
        osaekomi_assign_controllers.style.visibility = 'hidden'
    }
}

//////////////
// TIMELINE //
//////////////

const timeline_types = {
    'attack': {letter: 'A', name: 'Attack'},
    'osaekomi': {letter: 'O', name: 'Osaekomi'},
    'toketa': {letter: 'T', name: 'Toketa'},
    'shido': {letter: 'S', name: 'Shido'},
    'yuko': {letter: 'Y', name: 'Yuko'},
    'wazari': {letter: 'W', name: 'Wazari'},
    'ippon': {letter: 'I', name: 'Ippon'}
}
// sizes in pixels, keep in sync with style.css
const timeline_marker_width = 46
const timeline_marker_height = 18
const timeline_axis_height = 16
// the golden score part of the timeline grows in steps of one minute
const timeline_min_gs_span_ms = 2 * 60 * 1000

/**
 * The current time as shown on the main clock
 */
function get_timeline_time() {
    return {ms: fight_state.central_clock_ms, gs: fight_state.is_golden_score}
}

function add_timeline_event(fighter, type, time = get_timeline_time()) {
    const timeline_event = {id: fight_state.next_event_id, fighter: fighter, type: type, ms: time.ms, gs: time.gs}
    fight_state.next_event_id += 1
    fight_state.events.push(timeline_event)
    return timeline_event
}

function add_attack(fighter) {
    add_timeline_event(fighter, 'attack')
}

function get_timeline_event(id) {
    return fight_state.events.find((e) => e.id === id)
}

function get_timeline_records(fighter, type) {
    return fight_state.events.filter((e) => e.fighter === fighter && e.type === type)
}

/**
 * Deletes a record, a deleted score is also removed from the scoreboard
 */
function delete_timeline_event(id) {
    const record = get_timeline_event(id)
    if (record === undefined) {
        return
    }
    if (record.type in fight_state.points[record.fighter]) {
        remove_point(record.fighter, record.type, record)
    } else {
        fight_state.events = fight_state.events.filter((e) => e !== record)
    }
    update_timeline()
}

/**
 * The timeline covers the regular time, followed by golden score (if there is one)
 */
function get_timeline_scale() {
    let regular_ms = fight_state.fight_duration_ms
    let gs_ms = fight_state.is_golden_score ? fight_state.central_clock_ms : 0
    let has_gs = fight_state.is_golden_score

    for (const e of fight_state.events) {
        if (e.gs) {
            has_gs = true
            gs_ms = Math.max(gs_ms, e.ms)
        } else {
            regular_ms = Math.max(regular_ms, e.ms)
        }
    }

    let gs_span_ms = 0
    if (has_gs) {
        gs_span_ms = Math.max(timeline_min_gs_span_ms, Math.ceil((gs_ms + 30 * 1000) / (60 * 1000)) * 60 * 1000)
    }
    // avoid division by zero on a fight time of 0:00
    const total_ms = Math.max(regular_ms + gs_span_ms, 1000)

    return {regular_ms: regular_ms, gs_span_ms: gs_span_ms, total_ms: total_ms, has_gs: has_gs}
}

/**
 * Time passed since the beginning of the fight
 */
function get_elapsed_ms(time, scale) {
    return time.gs ? scale.regular_ms + time.ms : scale.regular_ms - time.ms
}

let timeline_axis_key = null

function update_timeline_axis(scale) {
    const key = `${scale.regular_ms},${scale.gs_span_ms}`
    if (key === timeline_axis_key) {
        return
    }
    timeline_axis_key = key

    const axis = document.getElementById('timeline_axis')
    axis.innerHTML = ''
    const add_label = (elapsed_ms, text, class_name) => {
        const label = document.createElement('span')
        label.className = class_name
        label.style.left = `${100 * elapsed_ms / scale.total_ms}%`
        label.textContent = text
        axis.appendChild(label)
    }

    const minute = 60 * 1000
    // regular time counts down
    for (let ms = scale.regular_ms; ms >= 0; ms -= minute) {
        if (!(scale.has_gs && ms === 0)) {
            add_label(scale.regular_ms - ms, format_time_minutes(ms), 'timeline_tick')
        }
    }
    // golden score counts up
    if (scale.has_gs) {
        for (let ms = minute; ms <= scale.gs_span_ms; ms += minute) {
            add_label(scale.regular_ms + ms, format_time_minutes(ms), 'timeline_tick')
        }
        add_label(scale.regular_ms, 'GS', 'timeline_gs')
    }
}

const timeline_markers = new Map() // event id -> div

function create_timeline_marker(id) {
    const marker = document.createElement('div')
    marker.innerHTML = '<span class="timeline_stem"></span><span class="timeline_pill"><b></b><small></small></span>'
    marker.dataset.eventId = id
    document.getElementById('timeline_track').appendChild(marker)
    timeline_markers.set(id, marker)
    return marker
}

function update_timeline() {
    const track = document.getElementById('timeline_track')
    const scale = get_timeline_scale()
    update_timeline_axis(scale)

    // current position in the fight
    const now = document.getElementById('timeline_now')
    now.style.display = fight_state.fight_started ? 'block' : 'none'
    const now_ms = Math.max(get_elapsed_ms(get_timeline_time(), scale), 0)
    now.style.left = `${100 * now_ms / scale.total_ms}%`

    // records
    const side_height = (track.clientHeight - timeline_axis_height) / 2
    const ids = new Set()
    for (let fighter = 0; fighter < 2; fighter++) {
        const records = fight_state.events
            .filter((e) => e.fighter === fighter)
            .map((e) => ({record: e, elapsed_ms: Math.max(get_elapsed_ms(e, scale), 0)}))
            .sort((a, b) => a.elapsed_ms - b.elapsed_ms)

        // records which are close in time are stacked away from the axis
        const lane_ends = []
        for (const item of records) {
            const x = track.clientWidth * item.elapsed_ms / scale.total_ms
            let lane = lane_ends.findIndex((end) => end <= x - timeline_marker_width / 2)
            if (lane === -1) {
                lane = lane_ends.length
            }
            lane_ends[lane] = x + timeline_marker_width / 2 + 1
            item.lane = lane
        }
        let lane_step = 0
        if (lane_ends.length > 1) {
            lane_step = Math.min(timeline_marker_height + 1, (side_height - timeline_marker_height) / (lane_ends.length - 1))
        }

        for (const item of records) {
            const record = item.record
            ids.add(record.id)
            const marker = timeline_markers.get(record.id) || create_timeline_marker(record.id)

            marker.className = `timeline_marker timeline_fighter_${fighter}`
            marker.style.left = `${100 * item.elapsed_ms / scale.total_ms}%`
            const offset = Math.max(item.lane * lane_step, 0)
            const position = `calc(50% + ${timeline_axis_height / 2 + offset}px)`
            marker.style.bottom = fighter === 0 ? position : ''
            marker.style.top = fighter === 0 ? '' : position
            marker.querySelector('.timeline_stem').style.height = `${offset + 4}px`
            marker.querySelector('b').textContent = timeline_types[record.type].letter
            marker.querySelector('small').textContent = format_time_minutes(record.ms)
        }
    }

    for (const [id, marker] of timeline_markers) {
        if (!ids.has(id)) {
            marker.remove()
            timeline_markers.delete(id)
        }
    }
    if (timeline_editor_event_id !== null && !ids.has(timeline_editor_event_id)) {
        close_timeline_editor()
    }
}

/////////////////////
// TIMELINE EDITOR //
/////////////////////

let timeline_editor_event_id = null
let timeline_editor_close_timeout = null

function open_timeline_editor(marker) {
    clearTimeout(timeline_editor_close_timeout)
    const id = Number(marker.dataset.eventId)
    const record = get_timeline_event(id)
    if (record === undefined || id === timeline_editor_event_id) {
        return
    }
    timeline_editor_event_id = id

    const side = record.fighter === 0 ? 'White' : 'Blue'
    const gs = record.gs ? ' (GS)' : ''
    document.getElementById('timeline_editor_title').textContent = `${side} - ${timeline_types[record.type].name}${gs}`
    const total_seconds = Math.floor(record.ms / 1000)
    document.getElementById('timeline_editor_minutes').value = Math.floor(total_seconds / 60)
    document.getElementById('timeline_editor_seconds').value = total_seconds % 60

    // white records open upwards, blue records open downwards
    const editor = document.getElementById('timeline_editor')
    editor.classList.remove('d-none')
    const rect = marker.querySelector('.timeline_pill').getBoundingClientRect()
    const left = rect.left + rect.width / 2 - editor.offsetWidth / 2
    const max_left = document.documentElement.clientWidth - editor.offsetWidth - 4
    editor.style.left = `${Math.max(4, Math.min(left, max_left))}px`
    editor.style.top = record.fighter === 0 ? `${rect.top - editor.offsetHeight - 2}px` : `${rect.bottom + 2}px`
}

function close_timeline_editor() {
    clearTimeout(timeline_editor_close_timeout)
    const editor = document.getElementById('timeline_editor')
    // release the focus, otherwise keyboard shortcuts stay blocked
    if (editor.contains(document.activeElement)) {
        document.activeElement.blur()
    }
    editor.classList.add('d-none')
    timeline_editor_event_id = null
}

/**
 * Close shortly after the mouse left, unless a value is being typed
 */
function schedule_close_timeline_editor() {
    clearTimeout(timeline_editor_close_timeout)
    timeline_editor_close_timeout = setTimeout(() => {
        const editor = document.getElementById('timeline_editor')
        const typing = editor.contains(document.activeElement) && document.activeElement.tagName === 'INPUT'
        if (!typing && !editor.matches(':hover')) {
            close_timeline_editor()
        }
    }, 400)
}

function timeline_editor_time_change() {
    const record = get_timeline_event(timeline_editor_event_id)
    if (record === undefined) {
        return
    }
    const minutes = get_number_from_input(document.getElementById('timeline_editor_minutes'))
    const seconds = get_number_from_input(document.getElementById('timeline_editor_seconds'))
    let ms = Math.max((minutes * 60 + seconds) * 1000, 0)
    if (!record.gs) {
        ms = Math.min(ms, get_timeline_scale().regular_ms)
    }
    record.ms = ms
    update_timeline()
}

function timeline_editor_delete() {
    delete_timeline_event(timeline_editor_event_id)
}

function register_timeline_mouse() {
    const track = document.getElementById('timeline_track')
    const editor = document.getElementById('timeline_editor')

    track.addEventListener("mouseover", (event) => {
        const marker = event.target.closest('.timeline_marker')
        const typing = editor.contains(document.activeElement)
        if (marker && !typing) {
            open_timeline_editor(marker)
        }
    })
    track.addEventListener("mouseout", (event) => {
        if (event.target.closest('.timeline_marker')) {
            schedule_close_timeline_editor()
        }
    })
    track.addEventListener("click", (event) => {
        const marker = event.target.closest('.timeline_marker')
        if (marker) {
            open_timeline_editor(marker)
        }
    })
    track.addEventListener("contextmenu", (event) => {
        const marker = event.target.closest('.timeline_marker')
        if (marker) {
            event.preventDefault()
            delete_timeline_event(Number(marker.dataset.eventId))
        }
    })

    editor.addEventListener("mouseenter", () => clearTimeout(timeline_editor_close_timeout))
    editor.addEventListener("mouseleave", schedule_close_timeline_editor)
    editor.addEventListener("focusout", schedule_close_timeline_editor)
    editor.addEventListener("keydown", (event) => {
        const close_keys = ["Enter", "NumpadEnter", "Escape", "Space"]
        if (close_keys.includes(event.code)) {
            event.preventDefault()
            // do not reset the fight on Enter
            event.stopPropagation()
            close_timeline_editor()
            if (event.code === "Space") { // Hajime/Matte must always work
                central_clock_time_click()
            }
        }
    })
}

//////////////////
// MASTER TIMER //
//////////////////

/**
 * A custom timer that compensates for delays, i.e., runs multiple time
 * steps if it is behind schedule
 */
let master_timer_next_tick_ms = null
let master_timer_delta_max_reported = 0
let master_timer_n_calls = 0
let master_timer_first_tick_ms
let master_timer_function = null
let master_timer_final = null
function master_timer_handler() {
    if (master_timer_next_tick_ms == null) {
        master_timer_next_tick_ms = window.performance.now()
        master_timer_first_tick_ms = master_timer_next_tick_ms
    }
    let now = window.performance.now()

    // check performance
    master_timer_n_calls += 1
    let average_call_frequency = (now - master_timer_first_tick_ms) / master_timer_n_calls
    if (master_timer_n_calls % 1000 === 0) {
        console.log(`Average call frequency: ${average_call_frequency}ms`)
    }

    let delta = now-master_timer_next_tick_ms
    if (delta >= master_timer_ms * 1.1 && delta > master_timer_delta_max_reported && master_timer_n_calls >= 1000) {
        master_timer_delta_max_reported = delta
        console.warn(`Master timer is behind. We would like to run it every ${master_timer_ms}ms, now is ${now}ms and the next tick is only at ${master_timer_next_tick_ms}ms (Delta: ${delta}ms)`)
    }

    // run all time steps until now
    while (master_timer_next_tick_ms <= now) {
        master_timer_function()
        master_timer_next_tick_ms += master_timer_ms
    }

    // set timer for next call
    let delay_until_next = Math.max(0, master_timer_next_tick_ms - now)
    setTimeout(master_timer_handler, delay_until_next)

    // wrap up
    master_timer_final()
}


//////////
// VIEW //
//////////

const broadcast = new BroadcastChannel("fight_state")

function broadcast_fight_state() {
    broadcast.postMessage(fight_state)
}

/**
 * Logic to enable the view-only window
 */
function display_view_only() {
    let div_body = document.querySelector('body')
    div_body.style.overflow = 'hidden'

    // hides what belongs to the control window only, such as the timeline
    div_body.classList.add('view_only')

    let optionals = document.getElementsByClassName('optional')

    for(let i = 0; i < optionals.length; i++) {
        optionals[i].classList.add('hidden')
    }

    window.scrollTo(0,0)
}

///////////
// START //
///////////

const url_params = new URLSearchParams(window.location.hash.slice(1))
const is_view = url_params.has('view')

if (is_view) {
    display_view_only()

    broadcast.onmessage = (event) => {
        fight_state = event.data
    }

    master_timer_function = function() {}
    master_timer_final = update_display
} else {
    master_timer_function = master_timer_tick
    master_timer_final = function() {
        update_display()
        broadcast_fight_state()
    }
    register_keys()
    register_timeline_mouse()
}
master_timer_handler()