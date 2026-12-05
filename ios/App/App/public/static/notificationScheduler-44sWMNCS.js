var e=`alexfit_scheduled_morning_notifications`,t=`alexfit:morning_notification_update`;function n(e=new Date){return`${e.getFullYear()}-${String(e.getMonth()+1).padStart(2,`0`)}-${String(e.getDate()).padStart(2,`0`)}`}function r(){try{let t=localStorage.getItem(e);if(t)return JSON.parse(t)}catch(e){console.error(`Failed to parse morning notifications:`,e)}return{}}function i({programId:i,programName:a,completedDay:o,totalDays:s=90}){if(o>=s){let n=r();return delete n[i],localStorage.setItem(e,JSON.stringify(n)),window.dispatchEvent(new CustomEvent(t,{detail:{programId:i,completed:!0}})),null}let c=o+1,l=new Date,u=n(l),d=new Date(l);d.setDate(d.getDate()+1);let f={programId:i,programName:a,completedDay:o,nextDay:c,totalDays:s,completedDate:u,targetDate:n(d)},p=r();p[i]=f;try{localStorage.setItem(e,JSON.stringify(p))}catch{}return typeof window<`u`&&typeof Notification<`u`&&`Notification`in window&&Notification.permission==="default"&&Notification.requestPermission().catch(()=>{}),window.dispatchEvent(new CustomEvent(t,{detail:f})),f}function a(e=!1){let t=r(),i=n(new Date),a=Object.keys(t);if(a.length===0)return null;for(let n of a){let r=t[n];if(r&&(e||i>=r.targetDate&&r.dismissedForDate!==i))return r}return null}function o(t){if(typeof window>`u`||typeof Notification>`u`||!(`Notification`in window)||Notification.permission!==`granted`)return;let i=n(new Date);if(t.notificationFiredForDate!==i)try{let n=`🌅 Good Morning! Time for Day ${t.nextDay} Workout!`,a=`You crushed Day ${t.completedDay} of ${t.programName}. Your Day ${t.nextDay} challenge is waiting for you!`;new Notification(n,{body:a,icon:`/favicon.png`,tag:`alexfit-morning-${t.programId}-${t.nextDay}`});let o=r();if(o[t.programId]){o[t.programId].notificationFiredForDate=i;try{localStorage.setItem(e,JSON.stringify(o))}catch{}}}catch(e){console.warn(`Native notification display failed:`,e)}}async function s(t,i){if(!t||!t.includes(`@`))return{sent:!1,message:`No valid user email provided.`};let a=r(),o=n(new Date),s=Object.keys(a);if(s.length===0)return{sent:!1,message:`No scheduled notifications found.`};for(let n of s){let r=a[n];if(r&&o>=r.targetDate&&r.notificationFiredForDate!==o){if((r.nextDay-1)%7+1==7){console.log(`[Email Notification] Day ${r.nextDay} is a scheduled Rest Day for ${r.programName}. Skipping workout email notification as requested.`),r.notificationFiredForDate=o,localStorage.setItem(e,JSON.stringify(a));continue}try{let n=`🌅 Good Morning! Time for Day ${r.nextDay} Workout - ${r.programName}`,s=`
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #090d16; color: #f8fafc; padding: 40px 20px; max-width: 600px; margin: 0 auto; border-radius: 16px; border: 1px solid #1e293b;">
            <div style="text-align: center; border-bottom: 2px solid #ef4444; padding-bottom: 20px; margin-bottom: 24px;">
              <h1 style="color: #ffffff; margin: 0; font-size: 26px; font-weight: 800; letter-spacing: -0.5px;">
                ALEX<span style="color: #ef4444;">FITNESSHUB</span>
              </h1>
              <p style="color: #94a3b8; font-size: 11px; margin: 6px 0 0; text-transform: uppercase; letter-spacing: 2px;">
                MORNING WORKOUT ALERT
              </p>
            </div>
            <div style="padding: 10px 0;">
              <h2 style="color: #ffffff; font-size: 20px; font-weight: 700; margin-bottom: 12px;">
                Good Morning, ${i||t.split(`@`)[0]||`Athlete`}!
              </h2>
              <p style="color: #cbd5e1; font-size: 15px; line-height: 1.6; margin-bottom: 16px;">
                You crushed Day ${r.completedDay} of your <strong>${r.programName}</strong>. Today is an active workout day, and <strong>Day ${r.nextDay}</strong> is waiting for you on your athlete desk!
              </p>
              <div style="background-color: #1e293b; border-left: 4px solid #ef4444; padding: 16px; border-radius: 8px; margin: 20px 0;">
                <p style="margin: 0; color: #f8fafc; font-weight: 600; font-size: 14px;">
                  📋 Protocol: Day ${r.nextDay} of ${r.totalDays}
                </p>
                <p style="margin: 6px 0 0; color: #94a3b8; font-size: 13px;">
                  Fuel up with high protein, hydrate with at least 500ml water before starting, and execute your sets with precision.
                </p>
              </div>
              <div style="text-align: center; margin-top: 30px;">
                <a href="https://alexfitnesshub.com" style="background-color: #ef4444; color: #ffffff; padding: 14px 28px; font-size: 14px; font-weight: 700; text-decoration: none; border-radius: 8px; display: inline-block; text-transform: uppercase; letter-spacing: 1px;">
                  Start Day ${r.nextDay} Workout
                </a>
              </div>
            </div>
            <div style="margin-top: 36px; padding-top: 20px; border-top: 1px solid #1e293b; text-align: center; color: #64748b; font-size: 12px;">
              <p style="margin: 0;">Stay committed. Consistency transforms athletic potential.</p>
              <p style="margin: 4px 0 0;">AlexFitnessHub &copy; 2026. All rights reserved.</p>
            </div>
          </div>
        `;return await fetch(`/api/resend/send`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({to:t,subject:n,html:s,programName:r.programName,dayNumber:r.nextDay})}),r.notificationFiredForDate=o,localStorage.setItem(e,JSON.stringify(a)),{sent:!0,message:`Dispatched workout email to ${t} for Day ${r.nextDay}`}}catch(e){console.warn(`[Email Notification] Failed to dispatch via Resend API:`,e)}}}return{sent:!1,message:`No workout notifications due for today.`}}async function c(e){let{userEmail:t,userName:r,programId:i,programName:a,completedDay:o=0,nextDay:s,totalDays:c,progressPercent:l=0,completedWorkoutCount:u=0,lastStoppedWorkoutName:d,forceSend:f=!1}=e;if(!t||!t.includes(`@`))return{sent:!1,message:`No valid user email provided.`};let p=`alexfit_email_sent_${i}_d${s}_${n(new Date)}`;if(!f&&typeof localStorage<`u`&&localStorage.getItem(p))return{sent:!0,message:`Notification already delivered to ${t} today.`};let m=r||t.split(`@`)[0]||`Athlete`,h=d||`Day ${s} Power Protocol`,g=l||Math.min(100,Math.round(s/c*100)),_=`🔥 Workout Alert: Day ${s} of ${a} is Ready!`,v=`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${_}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #0b0f19; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f3f4f6;">
        <div style="max-width: 600px; margin: 0 auto; padding: 32px 20px; background-color: #0f172a; border-radius: 16px; border: 1px solid #1e293b; margin-top: 20px; margin-bottom: 20px;">
          
          <!-- Header Logo & Subtitle -->
          <div style="text-align: center; border-bottom: 2px solid #ef4444; padding-bottom: 20px; margin-bottom: 24px;">
            <h1 style="color: #ffffff; margin: 0; font-size: 26px; font-weight: 900; letter-spacing: -0.5px;">
              ALEX<span style="color: #ef4444;">FITNESSHUB</span>
            </h1>
            <p style="color: #94a3b8; font-size: 11px; margin: 6px 0 0; text-transform: uppercase; letter-spacing: 2px; font-weight: 700;">
              ATHLETE PROGRAM TRACKING &amp; WORKOUT DISPATCH
            </p>
          </div>

          <!-- Hero Greeting -->
          <div style="text-align: center; margin-bottom: 24px;">
            <span style="background-color: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); color: #f87171; padding: 6px 14px; border-radius: 9999px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px;">
              ${a}
            </span>
            <h2 style="color: #ffffff; font-size: 22px; font-weight: 800; margin: 16px 0 8px;">
              Good Day, ${m}!
            </h2>
            <p style="color: #94a3b8; font-size: 14px; line-height: 1.5; margin: 0;">
              Your scheduled program workout is ready. Consistent execution is the bridge between goals and reality.
            </p>
          </div>

          <!-- Program & Tracking Summary Card -->
          <div style="background-color: #1e293b; border-radius: 12px; padding: 20px; border: 1px solid #334155; margin-bottom: 24px;">
            <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #334155; padding-bottom: 12px; margin-bottom: 14px;">
              <div>
                <p style="margin: 0; font-size: 11px; color: #94a3b8; text-transform: uppercase; font-weight: 700;">Next Scheduled Session</p>
                <p style="margin: 4px 0 0; font-size: 16px; color: #ffffff; font-weight: 800;">Day ${s} of ${c}</p>
              </div>
              <div style="text-align: right;">
                <p style="margin: 0; font-size: 11px; color: #94a3b8; text-transform: uppercase; font-weight: 700;">Program Progress</p>
                <p style="margin: 4px 0 0; font-size: 16px; color: #22c55e; font-weight: 800;">${g}%</p>
              </div>
            </div>

            <!-- Progress Bar -->
            <div style="width: 100%; background-color: #0f172a; height: 8px; border-radius: 9999px; overflow: hidden; margin-bottom: 16px;">
              <div style="background: linear-gradient(90deg, #ef4444, #f97316); width: ${g}%; height: 100%; border-radius: 9999px;"></div>
            </div>

            <!-- Session Details -->
            <div style="background-color: #0f172a; border-radius: 8px; padding: 12px 14px; border-left: 4px solid #ef4444;">
              <p style="margin: 0; font-size: 12px; color: #ef4444; font-weight: 700; text-transform: uppercase;">Session Focus</p>
              <p style="margin: 4px 0 0; font-size: 14px; color: #ffffff; font-weight: 700;">${h}</p>
              ${o>0?`<p style="margin: 4px 0 0; font-size: 12px; color: #94a3b8;">Completed checkpoint: Day ${o}</p>`:``}
            </div>
          </div>

          <!-- Direct Execution Button -->
          <div style="text-align: center; margin: 32px 0 24px;">
            <a href="https://alexfitnesshub.com" style="background-color: #ef4444; color: #ffffff; padding: 16px 32px; font-size: 15px; font-weight: 800; text-decoration: none; border-radius: 10px; display: inline-block; text-transform: uppercase; letter-spacing: 1px; box-shadow: 0 4px 14px rgba(239, 68, 68, 0.4);">
              Start Day ${s} Workout Now
            </a>
          </div>

          <!-- Athlete Directives & Nutrition Tips -->
          <div style="background-color: #182234; border-radius: 10px; padding: 16px; border: 1px dashed #3b82f6; margin-bottom: 24px;">
            <p style="margin: 0 0 8px; font-size: 13px; color: #60a5fa; font-weight: 700; text-transform: uppercase;">
              ⚡ Athlete Performance Checklist
            </p>
            <ul style="margin: 0; padding-left: 20px; font-size: 13px; color: #cbd5e1; line-height: 1.6;">
              <li>Drink 400ml - 500ml water 20 minutes before workout initiation</li>
              <li>Focus on full range of motion over sheer movement velocity</li>
              <li>Log your weight sets and reps to keep your progressive overload on target</li>
            </ul>
          </div>

          <!-- Footer -->
          <div style="border-top: 1px solid #1e293b; padding-top: 20px; text-align: center; color: #64748b; font-size: 12px; line-height: 1.5;">
            <p style="margin: 0;">Delivered directly to ${t} according to your program and tracking schedule.</p>
            <p style="margin: 4px 0 0;">Manage alert frequency anytime in the Hamburger Menu > Notification Settings.</p>
            <p style="margin: 12px 0 0; color: #475569;">AlexFitnessHub &copy; 2026. All rights reserved.</p>
          </div>

        </div>
      </body>
    </html>
  `;try{if((await fetch(`/api/resend/send`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({to:t,subject:_,html:v,programName:a,dayNumber:s})})).ok)return typeof localStorage<`u`&&localStorage.setItem(p,new Date().toISOString()),typeof window<`u`&&window.dispatchEvent(new CustomEvent(`alexfit:email_notification_delivered`,{detail:{email:t,programName:a,nextDay:s,timestamp:Date.now()}})),{sent:!0,message:`Delivered workout notification to ${t}`}}catch(e){console.warn(`[deliverProgramNotificationToEmail] Failed:`,e)}return{sent:!1,message:`Could not send email. Please check network connectivity.`}}export{o as a,i,s as n,a as r,c as t};