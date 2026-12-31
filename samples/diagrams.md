# 구성도 모음

mermaid 코드 블록은 그림으로 그려진다. 테마를 바꾸면 그림 색도 함께 바뀐다.

## 순서도

```mermaid
flowchart LR
    A["문서 열기"] --> B{"고쳤는가?"}
    B -->|"예"| C["자동 저장"]
    B -->|"아니오"| D["그대로 둔다"]
    C --> E["백업 남기기"]
```

## 시퀀스

```mermaid
sequenceDiagram
    participant U as 사용자
    participant E as 편집 화면
    participant F as 파일
    U->>E: 글자 입력
    E->>F: 1초 뒤 저장
    F-->>E: 저장 완료
    E-->>U: "저장됨" 표시
```

## 상태

```mermaid
stateDiagram-v2
    [*] --> 열림
    열림 --> 수정됨: 입력
    수정됨 --> 저장됨: 자동 저장
    저장됨 --> 수정됨: 입력
    수정됨 --> 충돌: 바깥에서 변경
    충돌 --> 저장됨: 하나를 고름
```
