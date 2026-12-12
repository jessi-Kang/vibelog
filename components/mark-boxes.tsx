/**
 * 사진·영상 위에 글이 가리키는 자리 테두리 — 글 안 그림(marked-media)과 크게 보기(lightbox)가 같이 쓴다.
 * 크게 볼 때 테두리가 빠지면 글이 가리키던 곳을 다시 찾아야 해서 같은 자리를 같은 모양으로 그린다 (12/12).
 *
 * 자리는 가리킬 것의 실제 테두리로 적고, 그리는 테두리는 그보다 바깥에 둔다 — 자리에 딱 맞춰 그리면
 * 선이 가리킬 것의 가장자리와 바로 위 글자를 덮었다 (12/12). 바깥 여백을 그림 크기에 대한 비율로
 * 두어 폰에서 그림이 작아져도 선과 내용 사이가 같은 비율로 남는다. 위아래·양옆 여백은 눈으로 같게
 * 보이도록 그림 비율(대개 가로가 긴 캡처)에 맞춰 세로를 조금 더 준다.
 */
import type { PostMark } from "@/lib/post-video";

const PAD_X = 0.008;
const PAD_Y = 0.013;

export function MarkBoxes({ marks }: { marks: PostMark[] }) {
  return (
    <>
      {marks.map((m, i) => (
        <span
          key={i}
          aria-hidden
          className="pointer-events-none absolute rounded-md border-2 border-accent md:border-[3px]"
          style={{
            left: `${(m.x - PAD_X) * 100}%`,
            top: `${(m.y - PAD_Y) * 100}%`,
            width: `${(m.w + 2 * PAD_X) * 100}%`,
            height: `${(m.h + 2 * PAD_Y) * 100}%`,
          }}
        />
      ))}
    </>
  );
}
