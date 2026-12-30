/**
 * 말풍선 폭을 글에 맞춘다 (12/31). 폭 상한까지 채우고 꺾으면 마지막 단어 하나만 다음 줄로 떨어지고
 * 윗줄 오른쪽은 비었다. 줄 수가 그대로인 가장 좁은 폭을 찾아 상자째 줄이면 줄 길이가 고르게 된다.
 *
 * text-wrap: balance는 글만 일찍 꺾고 상자는 그대로 두어 오른쪽이 통째로 빈다. 그래서 상자 폭을 바꾼다.
 */
export function fitBubble(el: HTMLElement) {
  el.style.width = "";
  // 재는 동안은 단어 가운데를 끊지 못하게 해서, 단어가 들어가지 않는 폭은 넘침으로 걸러 낸다
  el.style.overflowWrap = "normal";
  const height = el.offsetHeight;
  // offsetWidth는 소수점을 반올림해, 268.4px인 한 줄이 268px 칸에 갇혀 두 줄로 꺾인다
  let hi = Math.ceil(el.getBoundingClientRect().width);
  let lo = Math.floor(hi / 2);
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    el.style.width = `${mid}px`;
    if (el.offsetHeight > height || el.scrollWidth > el.clientWidth) lo = mid;
    else hi = mid;
  }
  el.style.width = `${hi}px`;
  el.style.overflowWrap = "";
}

/**
 * 폰트 조각은 그 글자가 처음 보일 때 받아 온다. 받기 전 폰트로 잰 폭은 받은 뒤의 글자와
 * 다를 수 있어, 폰트를 받으면 다시 재도록 부른다.
 */
export function onFontsLoaded(refit: () => void) {
  document.fonts?.addEventListener("loadingdone", refit);
  return () => document.fonts?.removeEventListener("loadingdone", refit);
}
